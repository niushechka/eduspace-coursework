// Вложения: лимиты, проверка расширения, размера и сигнатуры (magic bytes). Содержимое хранится в БД (bytea).
import { HttpError } from '../errors.js'

export const MAX_FILES = 10
export const MAX_FILE_MB = 10
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024

// Разрешённые расширения — как в интерфейсе (материалы к ДЗ).
export const ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip', 'rar', '7z',
  'png', 'jpg', 'jpeg', 'webp', 'svg', 'fig', 'sketch', 'psd', 'ai', 'md', 'json',
]

const MIME = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', json: 'application/json',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml',
  psd: 'image/vnd.adobe.photoshop', ai: 'application/postscript',
  gif: 'image/gif', rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
}

/** Файлы, которые безопасно показывать в браузере (inline). SVG и HTML — только скачивание. */
export const INLINE_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt']

export const mimeOf = (ext) => MIME[ext] ?? 'application/octet-stream'

export function getExtension(name) {
  const dot = String(name).lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b)
const ascii = (text) => [...text].map((c) => c.charCodeAt(0))
const isText = (buf) => !buf.subarray(0, 8192).includes(0)

const ZIP = (buf) => startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) || startsWith(buf, [0x50, 0x4b, 0x05, 0x06])
const OLE = (buf) => startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])

const SIGNATURES = {
  pdf: (buf) => startsWith(buf, ascii('%PDF')),
  ai: (buf) => startsWith(buf, ascii('%PDF')) || startsWith(buf, ascii('%!PS')),
  png: (buf) => startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (buf) => startsWith(buf, [0xff, 0xd8, 0xff]),
  jpeg: (buf) => startsWith(buf, [0xff, 0xd8, 0xff]),
  gif: (buf) => startsWith(buf, ascii('GIF87a')) || startsWith(buf, ascii('GIF89a')),
  rtf: (buf) => startsWith(buf, ascii('{\\rtf')),
  odt: ZIP,
  ods: ZIP,
  odp: ZIP,
  webp: (buf) => startsWith(buf, ascii('RIFF')) && startsWith(buf, ascii('WEBP'), 8),
  zip: ZIP,
  docx: ZIP,
  xlsx: ZIP,
  pptx: ZIP,
  sketch: ZIP,
  fig: (buf) => ZIP(buf) || startsWith(buf, ascii('fig-kiwi')) || startsWith(buf, ascii('fig-')),
  doc: OLE,
  xls: OLE,
  ppt: OLE,
  rar: (buf) => startsWith(buf, ascii('Rar!')),
  '7z': (buf) => startsWith(buf, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
  psd: (buf) => startsWith(buf, ascii('8BPS')),
  svg: (buf) => isText(buf) && /<svg[\s>]/i.test(buf.subarray(0, 4096).toString('utf8')),
}

/** Для текстовых форматов и исходников сигнатуры нет — проверяем, что это текст (без нулевых байт). */
export function matchesSignature(ext, buf) {
  const check = SIGNATURES[ext]
  if (check) return check(buf)
  return isText(buf)
}

const sanitizeName = (raw) => {
  const base = String(raw ?? '').split(/[\\/]/).pop()
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f"<>|?*:]/g, '').trim().slice(0, 255)
}

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/

function decodeBase64(value) {
  if (typeof value !== 'string' || !value) return null
  const payload = value.replace(/^data:[^;,]*(;[^;,]*)*;base64,/i, '').replace(/\s+/g, '')
  if (payload.length % 4 === 1 || !BASE64_RE.test(payload)) return null
  return Buffer.from(payload, 'base64')
}

/**
 * Разбирает и проверяет файлы из тела запроса: [{ name, data: base64 | dataURL }].
 * existingCount — сколько файлов уже прикреплено; extraAllowed — расширения ДЗ (поле accept).
 * Бросает HttpError с кодом первой проблемы и списком сообщений в fields.files.
 */
export function parseUploadedFiles(rawFiles, { existingCount = 0, extraAllowed = [], maxFiles = MAX_FILES, maxBytes = MAX_FILE_BYTES } = {}) {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
    throw new HttpError(400, 'NO_FILES', 'Прикрепите хотя бы один файл', { files: 'Файлы не переданы' })
  }
  const allowed = new Set(
    extraAllowed.length > 0
      ? extraAllowed.map((e) => e.replace(/^\./, '').toLowerCase())
      : ALLOWED_EXTENSIONS,
  )
  const problems = []
  const files = []

  if (existingCount + rawFiles.length > maxFiles) {
    problems.push({
      status: 400,
      code: 'TOO_MANY_FILES',
      message: `Можно прикрепить не более ${maxFiles} файлов (уже прикреплено: ${existingCount})`,
    })
  }

  for (const raw of rawFiles) {
    const name = sanitizeName(raw?.name)
    const ext = getExtension(name)
    if (!name) {
      problems.push({ status: 400, code: 'INVALID_FILE', message: 'У файла нет имени' })
      continue
    }
    if (!allowed.has(ext)) {
      problems.push({
        status: 400,
        code: 'FILE_TYPE_NOT_ALLOWED',
        message: `«${name}»: тип файла не поддерживается. Допустимы: ${[...allowed].join(', ')}`,
      })
      continue
    }
    // грубая оценка размера до декодирования — не раздуваем память огромными строками
    if (typeof raw.data === 'string' && raw.data.length > Math.ceil((maxBytes * 4) / 3) + 200) {
      problems.push({ status: 413, code: 'FILE_TOO_LARGE', message: `«${name}»: файл больше ${MAX_FILE_MB} МБ` })
      continue
    }
    const data = decodeBase64(raw.data)
    if (!data) {
      problems.push({ status: 400, code: 'INVALID_FILE', message: `«${name}»: содержимое не в формате base64` })
      continue
    }
    if (data.length === 0) {
      problems.push({ status: 400, code: 'FILE_EMPTY', message: `«${name}»: файл пустой` })
      continue
    }
    if (data.length > maxBytes) {
      problems.push({ status: 413, code: 'FILE_TOO_LARGE', message: `«${name}»: файл больше ${MAX_FILE_MB} МБ` })
      continue
    }
    if (!matchesSignature(ext, data)) {
      problems.push({
        status: 400,
        code: 'FILE_CONTENT_MISMATCH',
        message: `«${name}»: содержимое не соответствует расширению .${ext}`,
      })
      continue
    }
    if (files.some((f) => f.name === name)) {
      problems.push({ status: 400, code: 'DUPLICATE_FILE', message: `«${name}»: файл с таким именем уже в списке` })
      continue
    }
    files.push({ name, size: data.length, mimeType: mimeOf(ext), data })
  }

  if (problems.length > 0) {
    const [first] = problems
    throw new HttpError(first.status, first.code, first.message, { files: problems.map((p) => p.message).join('. ') })
  }
  return files
}

export const toAttachmentDto = (a) => ({
  id: a.id,
  homeworkId: a.homeworkId,
  submissionId: a.submissionId ?? null,
  name: a.name,
  size: a.size,
  type: a.mimeType,
  addedAt: a.createdAt,
})

/** Заголовок Content-Disposition с корректным именем для кириллицы (RFC 5987). */
export function contentDisposition(disposition, name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}
