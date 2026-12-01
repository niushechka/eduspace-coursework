/**
 * Категории ответа на домашнее задание, которые выбирает преподаватель.
 * Копия каталога сервера (web/backend/src/services/answerFormats.js) — держать в синхроне:
 * фронтенд и бэкенд собираются отдельно, общего пакета нет.
 * text_field — ответ текстом в поле; остальные — файлы с перечисленными расширениями.
 */
export const TEXT_FIELD = 'text_field'

export const ANSWER_FORMATS = [
  { value: TEXT_FIELD, label: 'Ответ текстом в поле', extensions: [] },
  { value: 'document', label: 'Текстовый документ', extensions: ['docx', 'doc', 'txt', 'pdf', 'odt', 'rtf', 'md'] },
  { value: 'image', label: 'Изображение', extensions: ['jpeg', 'jpg', 'png', 'gif', 'webp', 'pdf'] },
  { value: 'spreadsheet', label: 'Таблица', extensions: ['xlsx', 'xls', 'csv', 'ods'] },
  { value: 'presentation', label: 'Презентация', extensions: ['pptx', 'ppt', 'pdf', 'odp'] },
  { value: 'archive', label: 'Архив', extensions: ['zip', 'rar', '7z'] },
  { value: 'code', label: 'Исходный код', extensions: ['js', 'ts', 'py', 'java', 'cpp', 'c', 'cs', 'html', 'css', 'sql', 'zip'] },
]

export const DEFAULT_ANSWER_FORMATS = ANSWER_FORMATS.map((f) => f.value)

/** Список категорий задания в каноническом порядке; пустой — как раньше (все категории). */
export function normalizeFormats(list) {
  const set = new Set(Array.isArray(list) ? list : [])
  const result = DEFAULT_ANSWER_FORMATS.filter((v) => set.has(v))
  return result.length > 0 ? result : [...DEFAULT_ANSWER_FORMATS]
}

/** Расширения с точкой (".pdf") выбранных файловых категорий без повторов. */
export function formatExtensions(formats) {
  const chosen = new Set(formats)
  const result = []
  for (const f of ANSWER_FORMATS) {
    if (!chosen.has(f.value)) continue
    for (const ext of f.extensions) if (!result.includes(`.${ext}`)) result.push(`.${ext}`)
  }
  return result
}

/**
 * Подписи выбранных категорий с расширениями: «Изображение (.jpeg, .png)». Текстовое поле — без расширений.
 * allowed — необязательный список разрешённых расширений с точкой (если у задания он уже категорий).
 */
export function describeFormats(formats, allowed) {
  const chosen = new Set(formats)
  const limit = Array.isArray(allowed) ? new Set(allowed) : null
  const parts = []
  for (const f of ANSWER_FORMATS) {
    if (!chosen.has(f.value)) continue
    if (f.extensions.length === 0) {
      parts.push(f.label)
      continue
    }
    const exts = f.extensions.map((e) => `.${e}`).filter((e) => !limit || limit.has(e))
    if (exts.length > 0) parts.push(`${f.label} (${exts.join(', ')})`)
  }
  return parts
}

/** То же, только для файловых категорий (без текстового поля). */
export const describeFileFormats = (formats, allowed) => describeFormats(formats.filter((f) => f !== TEXT_FIELD), allowed)
