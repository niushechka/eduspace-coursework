import { api } from './http'

export const MAX_FILES = 10
export const MAX_FILE_MB = 10
export const MAX_FILE_SIZE = MAX_FILE_MB * 1024 * 1024

export const ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip', 'rar', '7z',
  'png', 'jpg', 'jpeg', 'webp', 'svg', 'fig', 'sketch', 'psd', 'ai', 'md', 'json',
]

const OPENABLE = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt']

export const getExtension = (name = '') => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export const canOpenAttachment = (attachment) => OPENABLE.includes(getExtension(attachment?.name))

/** Проверка одного файла: возвращает текст ошибки по-русски или '' если всё в порядке. */
export function validateFile(file, allowedExtensions = ALLOWED_EXTENSIONS) {
  const ext = getExtension(file.name)
  if (!allowedExtensions.includes(ext)) {
    return `«${file.name}»: тип файла не поддерживается. Допустимы: ${allowedExtensions.join(', ')}`
  }
  if (file.size === 0) return `«${file.name}»: файл пустой`
  if (file.size > MAX_FILE_SIZE) return `«${file.name}»: файл больше ${MAX_FILE_MB} МБ`
  return ''
}

/** Читает File в data URL (для отправки JSON `{ name, data }` на сервер). */
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error(`Не удалось прочитать файл «${file.name}»`))
    reader.readAsDataURL(file)
  })
}

/* ---------- Локальные подписки на обновление списков файлов в текущей вкладке ---------- */

const listeners = new Set()

function emit(homeworkId) {
  listeners.forEach((listener) => listener(homeworkId))
}

export function subscribeAttachments(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/* ---------- API ---------- */

export async function listAttachments(homeworkId) {
  if (!homeworkId) return []
  const data = await api.get(`/api/homeworks/${homeworkId}/attachments`)
  return data.items ?? []
}

/**
 * Загружает файлы к ДЗ преподавателя (POST /api/homeworks/:id/attachments).
 * Проверяет тип, размер и лимит, затем отправляет base64 на сервер.
 * Возвращает { added, errors }.
 */
export async function addAttachments(homeworkId, files, existingCount = null) {
  const currentCount = existingCount === null ? (await listAttachments(homeworkId)).length : existingCount
  const errors = []
  const accepted = []
  let slots = MAX_FILES - currentCount
  let overflow = 0

  for (const file of Array.from(files)) {
    const problem = validateFile(file)
    if (problem) errors.push(problem)
    else if (slots <= 0) overflow += 1
    else {
      accepted.push(file)
      slots -= 1
    }
  }
  if (overflow > 0) {
    errors.push(`К заданию можно прикрепить не более ${MAX_FILES} файлов — ещё не добавлено: ${overflow}`)
  }
  if (accepted.length === 0) return { added: [], errors }

  const encoded = await Promise.all(
    accepted.map(async (file) => ({
      name: file.name,
      data: await fileToDataUrl(file),
    })),
  )

  try {
    const data = await api.post(`/api/homeworks/${homeworkId}/attachments`, { files: encoded })
    emit(homeworkId)
    return { added: data.items ?? [], errors }
  } catch (error) {
    const message = error?.fields?.files ?? error?.message ?? 'Не удалось сохранить файлы'
    return { added: [], errors: [...errors, message] }
  }
}

export async function removeAttachment(homeworkId, attachmentId) {
  await api.delete(`/api/homeworks/${homeworkId}/attachments/${attachmentId}`)
  emit(homeworkId)
}

/** Отдаёт файл браузеру: авторизованный Blob → a[download]. */
export async function downloadAttachment(attachment) {
  const blob = await api.blob(`/api/attachments/${attachment.id}/download`)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = attachment.name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/** Открывает файл (pdf, изображение, txt) в новой вкладке. */
export async function openAttachment(attachment) {
  const blob = await api.blob(`/api/attachments/${attachment.id}/download?inline=1`)
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** Читает текстовый файл как строку (для предпросмотра при проверке работ). */
export async function readAttachmentText(attachment) {
  const blob = await api.blob(`/api/attachments/${attachment.id}/download`)
  return blob.text()
}
