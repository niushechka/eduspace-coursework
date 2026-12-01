// Чистые функции кабинета преподавателя: структура курсов, оценки, валидация.
import { gradeSeeds } from '../data/teacherData'

/** Короткий идентификатор для новых сущностей (вызывать из обработчиков, не из render). */
export const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`

/** «Фамилия Имя Отчество» → «Фамилия Имя». */
export const shortName = (name) => name.split(' ').slice(0, 2).join(' ')

export const typeLabels = { lesson: 'Урок', test: 'Тест', homework: 'ДЗ' }

/** Плоский список элементов курса с данными модуля. */
export function courseItems(course) {
  return course.modules.flatMap((module, moduleIndex) =>
    module.items.map((item) => ({ ...item, moduleId: module.id, moduleIndex, moduleTitle: module.title })),
  )
}

/** Оцениваемые элементы курса: домашние задания и тесты в порядке прохождения. */
export const gradableItems = (course) => courseItems(course).filter((item) => item.type !== 'lesson')

/** Максимальный балл: у ДЗ задаётся явно, у теста равен числу вопросов. */
export const itemMax = (item) => (item.type === 'homework' ? Number(item.max) || 0 : item.questions.length)

export function courseCounts(course) {
  const items = courseItems(course)
  const count = (type) => items.filter((item) => item.type === type).length
  return { lessons: count('lesson'), tests: count('test'), homework: count('homework') }
}

/** Начальные оценки: сиды в 10-балльной шкале пересчитываются в баллы заданий. */
export function createInitialGrades(courses) {
  const grades = {}
  for (const course of courses) {
    const items = gradableItems(course)
    const byStudent = {}
    for (const [studentId, values] of Object.entries(gradeSeeds[course.id] ?? {})) {
      const row = {}
      items.forEach((item, index) => {
        const value = values[index]
        if (value === null || value === undefined) return
        row[item.id] = Math.round((value / 10) * itemMax(item))
      })
      byStudent[studentId] = row
    }
    grades[course.id] = byStudent
  }
  return grades
}

/** Доля набранного балла от 0 до 1 или null, если задание не сдано. */
export function scoreRatio(score, item) {
  const max = itemMax(item)
  if (score === undefined || score === null || !max) return null
  return Math.min(1, score / max)
}

/** Сколько заданий студента имеют оценку. */
export const gradedCount = (row, items) => items.filter((item) => scoreRatio(row?.[item.id], item) !== null).length

/**
 * Средняя оценка студента только по выполненным работам, каждая нормирована к шкале 10
 * (ДЗ из 10 — как есть, тест из 3 — x/3·10). Не сданные работы в расчёт не входят
 * (null — оценок нет): срок многих заданий ещё не наступил.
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

export const formatScore = (value) => value.toFixed(1).replace('.', ',')

/** Дата из input[type=date] → «15 декабря 2026». */
export function formatDue(iso) {
  if (!iso) return '—'
  const date = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

/* ---------- Валидация ---------- */

export function validateCourseInfo(values) {
  const errors = {}
  const title = values.title.trim()
  if (!title) errors.title = 'Введите название курса'
  else if (title.length < 3) errors.title = 'Название — не короче 3 символов'
  else if (title.length > 120) errors.title = 'Название — не длиннее 120 символов'
  if (!values.category) errors.category = 'Выберите категорию'
  const description = values.description.trim()
  if (!description) errors.description = 'Добавьте описание курса'
  else if (description.length < 20) errors.description = 'Опишите курс подробнее — не короче 20 символов'
  return errors
}

const isWhole = (value, min, max) =>
  /^\d+$/.test(String(value).trim()) && Number(value) >= min && Number(value) <= max

export function validateLesson(values) {
  const errors = {}
  if (!values.title.trim()) errors.title = 'Введите название урока'
  if (!isWhole(values.minutes, 1, 600)) errors.minutes = 'От 1 до 600 минут'
  return errors
}

export function validateHomework(values) {
  const errors = {}
  if (!values.title.trim()) errors.title = 'Введите название задания'
  if (!values.description.trim()) errors.description = 'Опишите условие задания'
  if (!values.due) errors.due = 'Укажите дедлайн'
  if (!isWhole(values.max, 1, 100)) errors.max = 'Целое число от 1 до 100'
  return errors
}

/** Ошибка вопроса: текст, минимум два заполненных варианта, хотя бы один верный. */
export function questionError(q) {
  if (!q.text.trim()) return 'Введите текст вопроса'
  if (q.options.length < 2) return 'Нужно минимум два варианта ответа'
  if (q.options.some((opt) => !opt.text.trim())) return 'Заполните или удалите пустые варианты'
  if (!q.options.some((opt) => opt.correct)) return 'Отметьте хотя бы один верный ответ'
  return ''
}

export function validateTest(values) {
  const errors = {}
  if (!values.title.trim()) errors.title = 'Введите название теста'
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
