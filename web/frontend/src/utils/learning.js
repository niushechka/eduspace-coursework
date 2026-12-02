// Чистые функции для расчёта навигации и статусов обучения на базе ответов API.

const typeSegment = { lesson: 'lessons', test: 'tests', homework: 'homework' }

const PREFERRED_COURSE_PREFIX = 'eduspace.learning.preferredCourse.'

function preferredCourseKey(userId) {
  if (userId == null || userId === '') return null
  return PREFERRED_COURSE_PREFIX + userId
}

/** Последний выбранный курс в «Обучении» (по пользователю). */
export function getPreferredLearningCourseId(userId) {
  const key = preferredCourseKey(userId)
  if (!key || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (raw == null || raw === '') return null
    const id = Number(raw)
    return Number.isFinite(id) ? id : null
  } catch {
    return null
  }
}

/** Запомнить курс, чтобы пункт «Обучение» открывал его снова. */
export function setPreferredLearningCourseId(userId, courseId) {
  const key = preferredCourseKey(userId)
  if (!key || courseId == null || courseId === '') return
  const id = Number(courseId)
  if (!Number.isFinite(id)) return
  try {
    window.localStorage.setItem(key, String(id))
  } catch {
    // localStorage недоступен — запоминание только в рамках сессии не требуется
  }
}

/** Сбросить запомненный курс (отписка, блокировка и т.п.). */
export function clearPreferredLearningCourseId(userId) {
  const key = preferredCourseKey(userId)
  if (!key || typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

function enrolledLearningEntries(courses = []) {
  return courses.filter(
    (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
  )
}

/** Ссылка на элемент курса (урок, тест или ДЗ) — для теста/ДЗ это страница с описанием. */
export function itemPath(courseId, item) {
  return `/courses/${courseId}/${typeSegment[item.type]}/${item.id}`
}

/** Ссылка на выполнение теста или сдачу ДЗ (после превью). */
export function itemExecutePath(courseId, item) {
  const base = itemPath(courseId, item)
  if (item.type === 'test') return `${base}/take`
  if (item.type === 'homework') return `${base}/submit`
  return base
}

/** Плоский список элементов из структуры курса (modules). */
export function flattenModules(modules = []) {
  return modules.flatMap((module, moduleIndex) =>
    (module.items ?? []).map((item) => ({
      ...item,
      moduleIndex,
      moduleTitle: item.moduleTitle ?? module.title,
    })),
  )
}

/** Куда вести по кнопке «Продолжить» для курса из API. */
export function continuePath(courseId, courseView) {
  if (!courseView) return '/my-courses'
  if (courseView.current) return itemPath(courseId, courseView.current)
  const items = flattenModules(courseView.modules)
  const first = items.find((item) => item.type === 'lesson') ?? items[0]
  return first ? itemPath(courseId, first) : '/my-courses'
}

/** Точка входа в обучение по записи студента (текущий шаг или страница курса). */
export function courseLearningPath(entry) {
  if (!entry?.course?.id) return '/my-courses'
  if (entry.current) return itemPath(entry.course.id, entry.current)
  return `/courses/${entry.course.id}`
}

/**
 * Целевой курс для пункта меню «Обучение».
 * preferredCourseId — запомненный выбор; если курс ещё enrolled, он приоритетнее.
 */
export function learningTarget(courses = [], preferredCourseId = null) {
  const enrolled = enrolledLearningEntries(courses)
  if (enrolled.length === 0) return null

  const preferred =
    preferredCourseId != null
      ? enrolled.find((entry) => Number(entry.course?.id) === Number(preferredCourseId))
      : null
  const active = preferred ?? enrolled.find((entry) => entry.current) ?? enrolled[0]
  return {
    course: active.course,
    path: courseLearningPath(active),
    preferredValid: preferredCourseId == null || preferred != null,
  }
}

// ---------- Домашние задания ----------

export const hwStatusMeta = {
  none: { label: 'Не сдано', tone: 'neutral' },
  review: { label: 'На проверке', tone: 'flame' },
  rework: { label: 'На доработку', tone: 'truffle' },
  accepted: { label: 'Принято', tone: 'blue' },
  replaced: { label: 'Заменена новой', tone: 'neutral' },
}

/** ISO-дата дедлайна → «21 ноября, 23:59». */
export function formatDeadline(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

/** ISO-дата дедлайна → «21 ноября» / «сегодня» / «завтра». */
export function formatDeadlineShort(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((dayStart(date) - dayStart(new Date())) / 86_400_000)
  if (diffDays === 0) return 'сегодня'
  if (diffDays === 1) return 'завтра'
  if (diffDays === 2) return 'через 2 дня'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}
