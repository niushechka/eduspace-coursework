// Чистые функции для расчёта навигации и статусов обучения на базе ответов API.

const typeSegment = { lesson: 'lessons', test: 'tests', homework: 'homework' }

/** Ссылка на элемент курса (урок, тест или ДЗ). */
export function itemPath(courseId, item) {
  return `/courses/${courseId}/${typeSegment[item.type]}/${item.id}`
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

/** Целевой курс для пункта меню «Обучение». */
export function learningTarget(courses = []) {
  const enrolled = courses.filter((entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked')
  const active = enrolled.find((entry) => entry.current) ?? enrolled[0]
  if (!active) return null
  if (active.current) {
    return { course: active.course, path: itemPath(active.course.id, active.current) }
  }
  return { course: active.course, path: `/courses/${active.course.id}` }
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
