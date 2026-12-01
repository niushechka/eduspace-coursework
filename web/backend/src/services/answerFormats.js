// Форматы ответа на домашнее задание: преподаватель выбирает категории, в каких видах студент присылает работу.
// Единый каталог категорий. Копия для интерфейса — web/frontend/src/utils/answerFormats.js (держать в синхроне).
//   text_field — ответ текстом в поле (поле «content» сдачи, без файла);
//   остальные категории — файлы с перечисленными расширениями (расширение берётся из имени файла).
import { badRequest, HttpError } from '../errors.js'
import { getExtension } from './files.js'

export const TEXT_FIELD = 'text_field'

export const ANSWER_FORMAT_CATALOG = [
  { key: TEXT_FIELD, label: 'Ответ текстом в поле', extensions: [] },
  { key: 'document', label: 'Текстовый документ', extensions: ['docx', 'doc', 'txt', 'pdf', 'odt', 'rtf', 'md'] },
  { key: 'image', label: 'Изображение', extensions: ['jpeg', 'jpg', 'png', 'gif', 'webp', 'pdf'] },
  { key: 'spreadsheet', label: 'Таблица', extensions: ['xlsx', 'xls', 'csv', 'ods'] },
  { key: 'presentation', label: 'Презентация', extensions: ['pptx', 'ppt', 'pdf', 'odp'] },
  { key: 'archive', label: 'Архив', extensions: ['zip', 'rar', '7z'] },
  { key: 'code', label: 'Исходный код', extensions: ['js', 'ts', 'py', 'java', 'cpp', 'c', 'cs', 'html', 'css', 'sql', 'zip'] },
]

export const ANSWER_FORMATS = ANSWER_FORMAT_CATALOG.map((c) => c.key)
export const FILE_FORMATS = ANSWER_FORMAT_CATALOG.filter((c) => c.extensions.length > 0).map((c) => c.key)
// как было до появления выбора: можно прислать и текст, и файлы любой категории
export const DEFAULT_ANSWER_FORMATS = [...ANSWER_FORMATS]

const CATEGORY = Object.fromEntries(ANSWER_FORMAT_CATALOG.map((c) => [c.key, c]))
export const ANSWER_FORMAT_LABEL = Object.fromEntries(ANSWER_FORMAT_CATALOG.map((c) => [c.key, c.label]))

/** Список категорий ДЗ в каноническом порядке; пустой или неизвестный список заменяется значением по умолчанию. */
export function homeworkFormats(homework) {
  const set = new Set(homework?.answerFormats ?? [])
  const list = ANSWER_FORMATS.filter((f) => set.has(f))
  return list.length > 0 ? list : [...DEFAULT_ANSWER_FORMATS]
}

/** Расширения (без точки) выбранных файловых категорий, без повторов, в порядке каталога. */
export function formatExtensions(formats) {
  const result = []
  for (const key of formats) {
    for (const ext of CATEGORY[key]?.extensions ?? []) if (!result.includes(ext)) result.push(ext)
  }
  return result
}

/**
 * Расширения, которые принимает ДЗ: расширения выбранных категорий; если у ДЗ задан собственный список accept,
 * он дополнительно сужает выбор. Порядок — как в accept (если задан) или в каталоге.
 */
export function homeworkExtensions(homework) {
  const fromFormats = formatExtensions(homeworkFormats(homework))
  const accept = (homework?.accept ?? []).map((e) => e.replace(/^\./, '').toLowerCase())
  return accept.length > 0 ? [...new Set(accept)].filter((e) => fromFormats.includes(e)) : fromFormats
}

/** Проверка поля answerFormats из тела запроса преподавателя: непустой список известных ключей категорий. */
export function parseAnswerFormats(value) {
  const valid =
    Array.isArray(value) && value.length > 0 && value.every((f) => typeof f === 'string' && ANSWER_FORMATS.includes(f))
  if (!valid) {
    throw badRequest('Проверьте правильность заполнения полей', {
      answerFormats: `Выберите хотя бы один формат ответа из списка: ${ANSWER_FORMATS.join(', ')}`,
    })
  }
  return ANSWER_FORMATS.filter((f) => value.includes(f))
}

const dotted = (exts) => exts.map((e) => `.${e}`).join(', ')

/**
 * Отклоняет сдачу, содержащую ответ в формате, который преподаватель для этого ДЗ не разрешил.
 * fileNames — исходные имена присланных файлов: проверяется расширение имени (MIME клиента не учитывается).
 */
export function assertFormatsAllowed(homework, { hasText, hasFiles, fileNames = [] }) {
  const allowed = homeworkFormats(homework)
  const names = allowed.map((f) => ANSWER_FORMAT_LABEL[f]).join(', ')
  if (hasText && !allowed.includes(TEXT_FIELD)) {
    throw new HttpError(400, 'ANSWER_FORMAT_NOT_ALLOWED', `Для этого задания текстовый ответ не принимается. Допустимо: ${names}`, {
      content: 'Текстовый ответ не разрешён для этого задания',
    })
  }
  if (!hasFiles) return
  const extensions = formatExtensions(allowed)
  if (extensions.length === 0) {
    throw new HttpError(400, 'ANSWER_FORMAT_NOT_ALLOWED', `Для этого задания файлы не принимаются. Допустимо: ${names}`, {
      files: 'Файлы не разрешены для этого задания',
    })
  }
  const bad = fileNames
    .map((raw) => String(raw ?? '').split(/[\\/]/).pop().trim())
    .filter((name) => name && !extensions.includes(getExtension(name)))
  if (bad.length > 0) {
    const message = `Тип файла не разрешён для этого задания. Допустимые расширения: ${dotted(extensions)}`
    throw new HttpError(400, 'ANSWER_FILE_TYPE_NOT_ALLOWED', message, {
      files: `${bad.map((n) => `«${n}»`).join(', ')}: ${message}`,
    })
  }
}
