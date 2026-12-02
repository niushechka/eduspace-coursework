// Видео урока: сохранение на диск (не в БД), проверка типа/размера, публичный URL для плеера.
import fs from 'node:fs/promises'
import path from 'node:path'
import { HttpError } from '../errors.js'
import { getExtension } from './files.js'

export const MAX_VIDEO_MB = 200
export const MAX_VIDEO_BYTES = MAX_VIDEO_MB * 1024 * 1024
export const VIDEO_EXTENSIONS = ['mp4', 'webm']

const VIDEO_MIME = {
  mp4: 'video/mp4',
  webm: 'video/webm',
}

const startsWith = (buf, bytes, offset = 0) =>
  bytes.every((b, i) => buf[offset + i] === b)

const SIGNATURES = {
  // ISO BMFF: размер бокса + 'ftyp' на смещении 4
  mp4: (buf) => buf.length >= 8 && buf.toString('ascii', 4, 8) === 'ftyp',
  webm: (buf) => startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3]),
}

export const videoMimeOf = (ext) => VIDEO_MIME[ext] ?? 'application/octet-stream'

export function isExternalVideoUrl(url) {
  return typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim())
}

/** Загруженный файл (путь на диске) или null / внешняя ссылка. */
export function isStoredLessonVideo(videoUrl) {
  return Boolean(videoUrl) && !isExternalVideoUrl(videoUrl)
}

/** URL для клиента: прокси API для загруженных файлов, иначе исходная http(s)-ссылка. */
export function publicVideoUrl(lesson) {
  if (!lesson?.videoUrl) return null
  if (isExternalVideoUrl(lesson.videoUrl)) return lesson.videoUrl.trim()
  return `/api/lessons/${lesson.id}/video`
}

export function minutesFromDurationSeconds(seconds) {
  const n = Number(seconds)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(600, Math.max(1, Math.ceil(n / 60)))
}

function sanitizeFileName(raw) {
  const base = String(raw ?? '').split(/[\\/]/).pop()
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f"<>|?*:]/g, '').trim().slice(0, 255)
}

export function resolveUploadDir(config) {
  const root = config.uploadDir || 'uploads'
  return path.isAbsolute(root) ? root : path.resolve(process.cwd(), root)
}

export function storedVideoAbsolutePath(config, storedRelative) {
  const root = resolveUploadDir(config)
  const resolved = path.resolve(root, storedRelative)
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new HttpError(400, 'INVALID_FILE', 'Некорректный путь к видео')
  }
  return resolved
}

/** Относительный ключ хранения: lessons/{id}.mp4 */
export function storageKeyForLesson(lessonId, ext) {
  return path.posix.join('lessons', `${lessonId}.${ext}`)
}

export async function ensureUploadDirs(config) {
  const root = resolveUploadDir(config)
  await fs.mkdir(path.join(root, 'lessons'), { recursive: true })
  return root
}

/**
 * Разбирает бинарное тело загрузки: имя, расширение, MIME, буфер.
 * name — из query/header; contentType — из Content-Type.
 */
export function parseLessonVideoBuffer(buffer, { name = '', contentType = '' } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, 'FILE_EMPTY', 'Файл видео пустой', { video: 'Прикрепите файл mp4 или webm' })
  }
  if (buffer.length > MAX_VIDEO_BYTES) {
    throw new HttpError(413, 'FILE_TOO_LARGE', `Видео больше ${MAX_VIDEO_MB} МБ`, {
      video: `Максимальный размер — ${MAX_VIDEO_MB} МБ`,
    })
  }

  const fileName = sanitizeFileName(name)
  let ext = getExtension(fileName)
  if (!ext) {
    const mime = String(contentType).split(';')[0].trim().toLowerCase()
    if (mime === 'video/mp4') ext = 'mp4'
    else if (mime === 'video/webm') ext = 'webm'
  }
  if (!VIDEO_EXTENSIONS.includes(ext)) {
    throw new HttpError(400, 'FILE_TYPE_NOT_ALLOWED', 'Допустимы только видео mp4 и webm', {
      video: 'Выберите файл .mp4 или .webm',
    })
  }
  const check = SIGNATURES[ext]
  if (!check(buffer)) {
    throw new HttpError(400, 'FILE_CONTENT_MISMATCH', `Содержимое не соответствует расширению .${ext}`, {
      video: `Файл повреждён или это не .${ext}`,
    })
  }
  return {
    name: fileName || `lesson.${ext}`,
    ext,
    mimeType: videoMimeOf(ext),
    size: buffer.length,
    data: buffer,
  }
}

/** Удаляет файл урока на диске (все расширения), если videoUrl указывал на загрузку. */
export async function deleteStoredLessonVideo(config, lesson) {
  if (!isStoredLessonVideo(lesson?.videoUrl)) return
  const root = resolveUploadDir(config)
  const dir = path.join(root, 'lessons')
  try {
    const files = await fs.readdir(dir)
    const prefix = `${lesson.id}.`
    await Promise.all(
      files
        .filter((f) => f.startsWith(prefix))
        .map((f) => fs.unlink(path.join(dir, f)).catch(() => {})),
    )
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err
  }
}

/** Сохраняет видео, удаляя предыдущий файл того же урока. Возвращает storage key. */
export async function saveLessonVideoFile(config, lessonId, parsed) {
  await ensureUploadDirs(config)
  const root = resolveUploadDir(config)
  const dir = path.join(root, 'lessons')
  try {
    const files = await fs.readdir(dir)
    const prefix = `${lessonId}.`
    await Promise.all(
      files
        .filter((f) => f.startsWith(prefix))
        .map((f) => fs.unlink(path.join(dir, f)).catch(() => {})),
    )
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err
  }
  const key = storageKeyForLesson(lessonId, parsed.ext)
  const abs = storedVideoAbsolutePath(config, key)
  await fs.writeFile(abs, parsed.data)
  return key
}

export async function readStoredLessonVideo(config, lesson) {
  if (!isStoredLessonVideo(lesson.videoUrl)) return null
  const abs = storedVideoAbsolutePath(config, lesson.videoUrl)
  const data = await fs.readFile(abs)
  const ext = getExtension(lesson.videoUrl) || 'mp4'
  return { data, mimeType: videoMimeOf(ext), name: path.basename(abs) }
}
