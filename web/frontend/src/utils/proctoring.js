// Чистые функции контроля прохождения тестов: типы нарушений, слияние событий,
// определение недействительной попытки, группировка событий для кабинета преподавателя.
// Без React и браузерных API — проверяются обычным node-скриптом.

export const VIOLATION = {
  TAB_HIDDEN: 'tab_hidden',
  WINDOW_BLUR: 'window_blur',
  COPY: 'copy_attempt',
}

export const VIOLATION_LABEL = {
  [VIOLATION.TAB_HIDDEN]: 'Переключение вкладки / сворачивание окна',
  [VIOLATION.WINDOW_BLUR]: 'Потеря фокуса окна',
  [VIOLATION.COPY]: 'Попытка копирования',
}

/** Нарушения, из-за которых попытка недействительна. Попытка копирования — только предупреждение. */
const INVALIDATING = new Set([VIOLATION.TAB_HIDDEN, VIOLATION.WINDOW_BLUR])

export const INVALID_REASON = 'Нарушение правил: уход со страницы теста'
export const INVALID_STATUS = 'Не засчитан — нарушение правил'

export const DEDUPE_MS = 500
export const COPY_THROTTLE_MS = 2000

export const violationLabel = (type) => VIOLATION_LABEL[type] ?? 'Нарушение правил'
export const isInvalidating = (type) => INVALIDATING.has(type)

/** Есть ли среди нарушений хотя бы одно, делающее попытку недействительной. */
export const isInvalid = (violations) =>
  Array.isArray(violations) && violations.some((item) => item && isInvalidating(item.type))

const time = (iso) => {
  const value = new Date(iso).getTime()
  return Number.isNaN(value) ? 0 : value
}

/**
 * Добавляет событие в список без дублей.
 * Браузер при смене вкладки присылает и visibilitychange, и blur: если рядом (≤ DEDUPE_MS)
 * уже есть событие ухода, остаётся одно — «Переключение вкладки» важнее «Потери фокуса».
 */
export function mergeViolation(list, event, dedupeMs = DEDUPE_MS) {
  const last = list[list.length - 1]
  const away = (type) => type === VIOLATION.TAB_HIDDEN || type === VIOLATION.WINDOW_BLUR
  if (last && away(last.type) && away(event.type) && Math.abs(time(event.at) - time(last.at)) <= dedupeMs) {
    if (last.type === VIOLATION.WINDOW_BLUR && event.type === VIOLATION.TAB_HIDDEN) {
      return [...list.slice(0, -1), { ...last, type: VIOLATION.TAB_HIDDEN }]
    }
    return list
  }
  return [...list, event]
}

/** Можно ли записать попытку копирования (не чаще раза в COPY_THROTTLE_MS). */
export const canRecordCopy = (lastAt, now, throttleMs = COPY_THROTTLE_MS) =>
  lastAt === null || lastAt === undefined || now - lastAt >= throttleMs

/** Проставляет длительность отсутствия последнему событию ухода (по возвращении на страницу). */
export function closeAway(list, durationAwayMs) {
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (isInvalidating(list[index].type)) {
      if (list[index].durationAwayMs !== undefined) return list
      return list.map((item, i) => (i === index ? { ...item, durationAwayMs } : item))
    }
  }
  return list
}

/** Попытка недействительна → не зачтена и не считается пройденной для прогресса. */
export function finalizeAttempt(attempt, violations) {
  const list = Array.isArray(violations) ? violations : []
  const invalid = isInvalid(list)
  return {
    ...attempt,
    violations: list,
    invalid,
    invalidReason: invalid ? INVALID_REASON : null,
    passed: invalid ? false : attempt.passed,
    countsForProgress: !invalid,
  }
}

/** Попытка учитывается в прогрессе: старые записи без поля invalid считаются действительными. */
export const countsForProgress = (attempt) => !attempt?.invalid && attempt?.countsForProgress !== false

export const countPassedAttempts = (attempts) =>
  attempts.filter((attempt) => countsForProgress(attempt) && attempt.passed).length

/** Лучшая попытка среди учитываемых. */
export const bestCounted = (attempts) =>
  attempts
    .filter(countsForProgress)
    .reduce((acc, attempt) => (!acc || attempt.correct > acc.correct ? attempt : acc), null)

/** «2026-11-30T14:05:00Z» → «14:05:09»; для таймлайна нарушений. */
export function formatClockTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function formatDateTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  return `${day}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
}

/** 4500 → «5 с», 75000 → «1 мин 15 с». */
export function formatAway(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const total = Math.max(1, Math.round(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes === 0) return `${seconds} с`
  return seconds === 0 ? `${minutes} мин` : `${minutes} мин ${seconds} с`
}

// ---------- Кабинет преподавателя ----------

export const sameEmail = (left, right) =>
  typeof left === 'string' && typeof right === 'string' && left.trim().toLowerCase() === right.trim().toLowerCase()

/** События студента (по email, без учёта регистра). */
export const eventsOfStudent = (events, email) => events.filter((event) => sameEmail(event.studentEmail, email))

/** События одной попытки → [{ attemptId, courseId, testId, ..., events, invalid }], по времени начала. */
export function groupByAttempt(events) {
  const groups = new Map()
  for (const event of events) {
    const key = event.attemptId || `${event.courseId}/${event.testId}`
    if (!groups.has(key)) {
      groups.set(key, {
        attemptId: key,
        studentName: event.studentName ?? '',
        courseId: event.courseId,
        courseTitle: event.courseTitle ?? '',
        testId: event.testId,
        testTitle: event.testTitle ?? '',
        testOrder: Number.isInteger(event.testOrder) ? event.testOrder : null,
        events: [],
      })
    }
    groups.get(key).events.push(event)
  }
  return [...groups.values()]
    .map((group) => {
      const sorted = [...group.events].sort((a, b) => time(a.at) - time(b.at))
      return { ...group, events: sorted, startedAt: sorted[0].at, invalid: sorted.some((e) => e.invalid) }
    })
    .sort((a, b) => time(a.startedAt) - time(b.startedAt))
}

/** Какому тесту курса преподавателя соответствует группа: по id, затем по названию, затем по порядку. */
export function matchTest(group, tests) {
  return (
    tests.find((test) => test.id === group.testId) ??
    tests.find((test) => group.testTitle && test.title === group.testTitle) ??
    (group.testOrder !== null ? tests[group.testOrder] : undefined) ??
    null
  )
}
