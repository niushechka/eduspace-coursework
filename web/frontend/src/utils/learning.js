// Чистые функции для расчёта состояния обучения: прогресс, блокировки, ссылки.
import { courses } from '../data/catalog'
import { getCurriculum } from '../data/curricula'

export const itemKey = (slug, itemId) => `${slug}/${itemId}`

const flatCache = new Map()

/** Плоский список элементов курса в порядке прохождения (с данными модуля). */
export function flatItems(slug) {
  if (!flatCache.has(slug)) {
    const modules = getCurriculum(slug) ?? []
    const list = modules.flatMap((module, moduleIndex) =>
      module.items.map((item) => ({ ...item, moduleIndex, moduleTitle: module.title, moduleShort: module.short })),
    )
    flatCache.set(slug, list)
  }
  return flatCache.get(slug)
}

export function isDone(data, slug, itemId) {
  return Boolean(data.done[itemKey(slug, itemId)])
}

/** Модуль открыт, если в предыдущих модулях пройдены все уроки и тесты (ДЗ проверяются отдельно). */
export function isModuleUnlocked(data, slug, moduleIndex) {
  const modules = getCurriculum(slug) ?? []
  for (let i = 0; i < moduleIndex; i += 1) {
    const blocked = modules[i].items.some(
      (item) => item.type !== 'homework' && !isDone(data, slug, item.id),
    )
    if (blocked) return false
  }
  return true
}

/** Текущий элемент: первый непройденный урок или тест в открытом модуле. */
export function currentItem(data, slug) {
  return (
    flatItems(slug).find(
      (item) =>
        item.type !== 'homework' &&
        isModuleUnlocked(data, slug, item.moduleIndex) &&
        !isDone(data, slug, item.id),
    ) ?? null
  )
}

/** Статус элемента для дерева: done | current | todo | locked. */
export function itemStatus(data, slug, item) {
  if (!isModuleUnlocked(data, slug, item.moduleIndex)) return 'locked'
  if (isDone(data, slug, item.id)) return 'done'
  const current = currentItem(data, slug)
  return current && current.id === item.id ? 'current' : 'todo'
}

/** Прогресс считается по урокам. */
export function courseProgress(data, slug) {
  const lessons = flatItems(slug).filter((item) => item.type === 'lesson')
  const done = lessons.filter((item) => isDone(data, slug, item.id)).length
  const total = lessons.length
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 }
}

export function isCourseCompleted(data, slug) {
  const items = flatItems(slug)
  return items.length > 0 && items.every((item) => isDone(data, slug, item.id))
}

const typeSegment = { lesson: 'lessons', test: 'tests', homework: 'homework' }

export function itemPath(slug, item) {
  return `/courses/${slug}/${typeSegment[item.type]}/${item.id}`
}

/** Куда вести по кнопке «Продолжить» для курса. */
export function continuePath(data, slug) {
  const current = currentItem(data, slug)
  if (current) return itemPath(slug, current)
  const items = flatItems(slug)
  const first = items.find((item) => item.type === 'lesson')
  return first ? itemPath(slug, first) : '/my-courses'
}

/** Курс, который открывает пункт меню «Обучение». */
export function learningTarget(data) {
  const enrolled = courses.filter((course) => data.enrollments[course.slug] === 'enrolled')
  const active =
    enrolled.find((course) => currentItem(data, course.slug)) ?? enrolled[0]
  return active ? { course: active, path: continuePath(data, active.slug) } : null
}

/** Предыдущий и следующий элементы в порядке курса. */
export function neighbours(slug, itemId) {
  const items = flatItems(slug)
  const index = items.findIndex((item) => item.id === itemId)
  return { prev: items[index - 1] ?? null, next: items[index + 1] ?? null }
}

export function enrolledCourses(data) {
  return courses.filter((course) => data.enrollments[course.slug] === 'enrolled')
}

export function getModuleOf(slug, itemId) {
  return flatItems(slug).find((item) => item.id === itemId) ?? null
}

// ---------- Тесты ----------

export function testInfo(data, slug, testId, def) {
  const attempts = data.attempts[itemKey(slug, testId)] ?? []
  const best = attempts.reduce(
    (acc, attempt) => (!acc || attempt.correct > acc.correct ? attempt : acc),
    null,
  )
  const passed = attempts.some((attempt) => attempt.passed)
  return {
    attempts,
    used: attempts.length,
    left: Math.max(0, def.maxAttempts - attempts.length),
    best,
    passed,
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

export function hwStatus(data, slug, hwId) {
  const list = data.submissions[itemKey(slug, hwId)] ?? []
  return list.length ? list[list.length - 1].status : 'none'
}

/** Домашние задания, по которым нужно действие: не сданы или возвращены на доработку. */
export function pendingHomeworkCount(data) {
  let count = 0
  for (const course of enrolledCourses(data)) {
    for (const item of flatItems(course.slug)) {
      if (item.type !== 'homework') continue
      if (!isModuleUnlocked(data, course.slug, item.moduleIndex)) continue
      const status = hwStatus(data, course.slug, item.id)
      if (status === 'none' || status === 'rework') count += 1
    }
  }
  return count
}
