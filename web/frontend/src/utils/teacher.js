// Чистые функции кабинета преподавателя: структура курсов, оценки, валидация.

export const courseStatusMeta = {
  draft: { label: 'Черновик', tone: 'neutral' },
  published: { label: 'Опубликован', tone: 'dark' },
  blocked: { label: 'Заблокирован', tone: 'truffle' },
}

export const submissionStatusMeta = {
  review: { label: 'На проверке', tone: 'flame' },
  accepted: { label: 'Принято', tone: 'blue' },
  rework: { label: 'На доработку', tone: 'truffle' },
}

/** Короткий идентификатор для новых несохранённых вопросов/вариантов (вызывать из обработчиков, не из render). */
export const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`

/** «Фамилия Имя Отчество» → «Фамилия И.О.» (без отчества — «Фамилия И.»). */
export const shortName = (name = '') => {
  const [last = '', first = '', middle = ''] = String(name).trim().split(/\s+/).filter(Boolean)
  const initial = (part) => (part ? `${part[0].toLocaleUpperCase('ru-RU')}.` : '')
  const initials = `${initial(first)}${initial(middle)}`
  return [last, initials].filter(Boolean).join(' ')
}

export const typeLabels = { lesson: 'Урок', test: 'Тест', homework: 'ДЗ' }

/** Плоский список элементов курса с данными модуля. */
export function courseItems(course) {
  return (course?.modules ?? []).flatMap((module, moduleIndex) =>
    (module.items ?? []).map((item) => ({ ...item, moduleId: module.id, moduleIndex, moduleTitle: module.title })),
  )
}

/** Оцениваемые элементы курса: домашние задания и тесты в порядке прохождения. */
export const gradableItems = (course) => courseItems(course).filter((item) => item.type !== 'lesson')

/** Максимальный балл: у ДЗ задаётся явно, у теста равен числу вопросов. */
export const itemMax = (item) =>
  item.type === 'homework' ? Number(item.max) || 0 : (item.questions?.length ?? (Number(item.max) || 0))

/** Счётчики уроков / тестов / ДЗ: из структуры курса, иначе из API `counts`. */
export function courseCounts(course) {
  if (Array.isArray(course?.modules)) {
    const items = courseItems(course)
    const count = (type) => items.filter((item) => item.type === type).length
    return { lessons: count('lesson'), tests: count('test'), homework: count('homework') }
  }
  if (course?.counts) return course.counts
  return { lessons: 0, tests: 0, homework: 0 }
}

/** Доля набранного балла от 0 до 1 или null, если задание не сдано. */
export function scoreRatio(score, item) {
  const max = itemMax(item)
  if (score === undefined || score === null || !max) return null
  return Math.min(1, score / max)
}

/** Оценка по шкале 10 (доля × 10, как в среднем) или null, если задание не сдано. */
export function scoreOnTen(score, item) {
  const ratio = scoreRatio(score, item)
  return ratio === null ? null : ratio * 10
}

/** Оценка по шкале 10 для таблицы: целое без дробной части, иначе один знак («7,5», «6,7», «10»). */
export function formatTenScore(value) {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : formatScore(rounded)
}

/** Подпись «X из Y» (верных ответов из вопросов теста) или null, если счёта нет в данных. */
export function correctOfTotal(score, item) {
  const total = Number(item?.max)
  const correct = Number(score)
  if (score === undefined || score === null || !Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) return null
  return `${Math.min(Math.max(Math.round(correct), 0), total)} из ${total}`
}

/** Сколько заданий студента имеют оценку. */
export const gradedCount = (row, items) => items.filter((item) => scoreRatio(row?.[item.id], item) !== null).length

/**
 * Средняя оценка студента только по выполненным работам, каждая нормирована к шкале 10.
 */
export function averageScore(row, items) {
  const ratios = items.map((item) => scoreRatio(row?.[item.id], item)).filter((value) => value !== null)
  if (!ratios.length) return null
  return (ratios.reduce((sum, value) => sum + value, 0) / ratios.length) * 10
}

/** Средний балл (шкала 10) ниже порога — студент отстаёт. */
export const LAGGING_AVG = 6
/** Средний балл (шкала 10) не ниже порога — отличник (то же, что 4,5 из 5). */
export const EXCELLENT_AVG = 9

/** 'low' — отстаёт, 'top' — отличник, null — обычный результат или оценок нет. */
export function avgStatus(avg) {
  if (avg === null || avg === undefined) return null
  if (avg < LAGGING_AVG) return 'low'
  if (avg >= EXCELLENT_AVG) return 'top'
  return null
}

/** Порог «сдано» для ДЗ: у заданий нет собственного проходного балла, поэтому 60% от максимума (6 из 10). */
export const HOMEWORK_PASS_RATIO = 0.6

/**
 * Тон ячейки журнала — только «сдано» / «не сдано» / «нет оценки».
 * Тест: флаг зачёта с сервера (`passed`), ДЗ (и тест без флага) — доля от максимума против порога.
 * 'good' — сдано (синий), 'low' — не сдано (бордовый), 'none' — нет оценки.
 */
export function passTone(ratio, { isTest = false, passed } = {}) {
  if (ratio === null) return 'none'
  if (isTest && typeof passed === 'boolean') return passed ? 'good' : 'low'
  return ratio >= HOMEWORK_PASS_RATIO - 1e-9 ? 'good' : 'low'
}

export const formatScore = (value) => value.toFixed(1).replace('.', ',')

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
/** Максимальный горизонт дедлайна ДЗ от текущей даты (МСК). */
export const MAX_DEADLINE_YEARS = 5

/** Сегодняшняя календарная дата в Москве в формате YYYY-MM-DD. */
export function moscowDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(date)
}

/** YYYY-MM-DD через N лет от «сегодня» по Москве (для max у input[type=date]). */
export function moscowDateYearsFromNow(years = MAX_DEADLINE_YEARS, date = new Date()) {
  const [y, m, d] = moscowDateString(date).split('-').map(Number)
  const next = new Date(Date.UTC(y + years, m - 1, d))
  const yyyy = String(next.getUTCFullYear()).padStart(4, '0')
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(next.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** Проверяет, что строка — реальная календарная дата YYYY-MM-DD. */
export function isValidDateOnly(value) {
  const raw = String(value ?? '').trim()
  if (!DATE_ONLY_RE.test(raw)) return false
  const [y, m, d] = raw.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Преобразует ISO-дату или YYYY-MM-DD в значение для input[type=date] (часовой пояс Москвы). */
export function toDateInputValue(iso) {
  if (!iso) return ''
  const raw = String(iso).trim()
  if (DATE_ONLY_RE.test(raw)) return isValidDateOnly(raw) ? raw : ''
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  return moscowDateString(date)
}

/** Дата из input[type=date] или ISO → «15 декабря 2026». */
export function formatDue(iso) {
  if (!iso) return '—'
  const raw = String(iso).trim()
  const date = DATE_ONLY_RE.test(raw) ? new Date(`${raw}T00:00:00`) : new Date(raw)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' })
}

/** ISO-дата заявки → «3 дек» (календарный день по Москве). */
export function formatShortDate(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' })
    .replace(/\.$/, '')
}

/**
 * Ошибка дедлайна ДЗ или '' если дата допустима.
 * Для YYYY-MM-DD срок — конец этого дня по Москве; нельзя прошлое и дальше MAX_DEADLINE_YEARS лет.
 */
export function dueError(value, { required = true, now = new Date() } = {}) {
  const raw = String(value ?? '').trim()
  if (!raw) return required ? 'Укажите дедлайн' : ''
  if (DATE_ONLY_RE.test(raw)) {
    if (!isValidDateOnly(raw)) return 'Некорректная дата дедлайна'
    const today = moscowDateString(now)
    if (raw < today) return 'Дедлайн не может быть в прошлом'
    if (raw > moscowDateYearsFromNow(MAX_DEADLINE_YEARS, now)) {
      return `Дедлайн слишком далёкий — не дальше ${MAX_DEADLINE_YEARS} лет`
    }
    return ''
  }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return 'Некорректная дата дедлайна'
  if (date.getTime() < now.getTime()) return 'Дедлайн не может быть в прошлом'
  const max = new Date(now)
  max.setFullYear(max.getFullYear() + MAX_DEADLINE_YEARS)
  if (date.getTime() > max.getTime()) {
    return `Дедлайн слишком далёкий — не дальше ${MAX_DEADLINE_YEARS} лет`
  }
  return ''
}

/* ---------- Валидация ---------- */

export function validateCourseInfo(values) {
  const errors = {}
  const title = (values.title ?? '').trim()
  if (!title) errors.title = 'Введите название курса'
  else if (title.length < 3) errors.title = 'Название — не короче 3 символов'
  else if (title.length > 120) errors.title = 'Название — не длиннее 120 символов'
  if (!values.category && !values.categoryId) errors.category = 'Выберите категорию'
  const description = (values.description ?? '').trim()
  if (!description) errors.description = 'Добавьте описание курса'
  else if (description.length < 20) errors.description = 'Опишите курс подробнее — не короче 20 символов'
  else if (description.length > 5000) errors.description = 'Описание — не длиннее 5000 символов'
  return errors
}

const isWhole = (value, min, max) =>
  /^\d+$/.test(String(value).trim()) && Number(value) >= min && Number(value) <= max

export function validateLesson(values) {
  const errors = {}
  const title = String(values.title ?? '').trim()
  if (!title) errors.title = 'Введите название урока'
  else if (title.length > 200) errors.title = 'Название — не длиннее 200 символов'
  if (!isWhole(values.minutes, 1, 600)) errors.minutes = 'От 1 до 600 минут'
  return errors
}

export function validateHomework(values) {
  const errors = {}
  const title = String(values.title ?? '').trim()
  if (!title) errors.title = 'Введите название задания'
  else if (title.length > 200) errors.title = 'Название — не длиннее 200 символов'
  const description = String(values.description ?? '').trim()
  if (!description) errors.description = 'Опишите условие задания'
  else if (description.length > 10_000) errors.description = 'Описание — не длиннее 10000 символов'
  const dueMessage = dueError(values.due)
  if (dueMessage) errors.due = dueMessage
  if (!isWhole(values.max, 1, 100)) errors.max = 'Целое число от 1 до 100'
  if (Array.isArray(values.answerFormats) && values.answerFormats.length === 0) {
    errors.answerFormats = 'Выберите хотя бы один формат ответа'
  }
  return errors
}

/** Ошибка вопроса: текст, минимум два заполненных варианта, хотя бы один верный. */
export function questionError(q) {
  const text = String(q.text ?? '').trim()
  if (!text) return 'Введите текст вопроса'
  if (text.length > 2000) return 'Текст вопроса — не длиннее 2000 символов'
  if (q.options.length < 2) return 'Нужно минимум два варианта ответа'
  if (q.options.length > 10) return 'Не более 10 вариантов'
  if (q.options.some((opt) => !String(opt.text ?? '').trim())) return 'Заполните или удалите пустые варианты'
  if (q.options.some((opt) => String(opt.text ?? '').trim().length > 500)) {
    return 'Вариант не длиннее 500 символов'
  }
  if (!q.options.some((opt) => opt.correct)) return 'Отметьте хотя бы один верный ответ'
  return ''
}

export function validateTest(values) {
  const errors = {}
  const title = String(values.title ?? '').trim()
  if (!title) errors.title = 'Введите название теста'
  else if (title.length > 200) errors.title = 'Название — не длиннее 200 символов'
  if (!isWhole(values.timeLimitMin, 1, 300)) errors.timeLimitMin = 'От 1 до 300 минут'
  if (!isWhole(values.maxAttempts, 1, 10)) errors.maxAttempts = 'От 1 до 10 попыток'
  const total = values.questions.length
  if (total === 0) errors.questions = 'Добавьте хотя бы один вопрос'
  if (!isWhole(values.passScore, 1, Math.max(total, 1))) {
    errors.passScore = total ? `От 1 до ${total}` : 'Сначала добавьте вопросы'
  }
  const problems = {}
  values.questions.forEach((q) => {
    const message = questionError(q)
    if (message) problems[q.id] = message
  })
  if (Object.keys(problems).length) errors.questionProblems = problems
  return errors
}

const validators = { lesson: validateLesson, test: validateTest, homework: validateHomework }

/** Что мешает публикации курса: список понятных замечаний. */
export function publishIssues(course) {
  const issues = []
  const info = validateCourseInfo(course)
  if (info.title) issues.push(info.title)
  if (info.description) issues.push(info.description)
  const items = courseItems(course)
  if (!items.some((item) => item.type === 'lesson')) issues.push('Добавьте в курс хотя бы один урок')
  for (const item of items) {
    const errors = validators[item.type](item)
    if (Object.keys(errors).length === 0) continue
    let detail = 'заполните обязательные поля'
    if (item.type === 'test' && errors.questions) detail = 'нет вопросов'
    else if (item.type === 'test' && errors.questionProblems) detail = 'есть незаполненные вопросы'
    issues.push(`${typeLabels[item.type]} «${item.title || 'без названия'}»: ${detail}`)
  }
  return issues
}
