// Программа курса (модули → уроки, ДЗ, тесты) и состояние обучения студента:
// блокировки модулей, «пройден», правило отмены, прогресс, выдача сертификата.
// Правила повторяют фронтенд (utils/learning.js): модуль открыт, когда в предыдущих модулях
// пройдены все уроки и тесты; домашние задания на открытие модулей не влияют.
import { homeworkFormats } from './answerFormats.js'
import { avgStatus, averageScore, ratio } from './teacherStats.js'

export const ACTIVE_ENROLLMENT = ['active', 'completed']

const TYPE_ORDER = { lesson: 0, homework: 1, test: 2 }
const byOrder = (a, b) => a.orderIndex - b.orderIndex || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.id - b.id

const hwStatusOf = { submitted: 'review', graded: 'accepted', needs_revision: 'rework', replaced: 'replaced' }
export const toUiSubmissionStatus = (status) => hwStatusOf[status] ?? status

export const SUBMISSION_STATUS_LABEL = {
  none: 'Не сдано',
  review: 'На проверке',
  rework: 'На доработку',
  accepted: 'Принято',
  replaced: 'Заменена новой',
}

/**
 * Загружает структуру курса. Возвращает { modules, items }:
 * modules — [{ id, number, title, items }], items — плоский список в порядке прохождения.
 */
export async function loadStructure(prisma, courseId, { includeBlockedLessons = false } = {}) {
  const [modules, lessons, homeworks, tests] = await Promise.all([
    prisma.courseModule.findMany({ where: { courseId }, orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] }),
    prisma.lesson.findMany({
      where: { courseId, ...(includeBlockedLessons ? {} : { isBlocked: false }) },
      select: { id: true, moduleId: true, title: true, durationMin: true, orderIndex: true, isBlocked: true, blockReason: true },
    }),
    prisma.homework.findMany({
      where: { courseId },
      select: { id: true, moduleId: true, title: true, deadline: true, maxScore: true, orderIndex: true, answerFormats: true },
    }),
    prisma.test.findMany({
      where: { courseId },
      select: {
        id: true, moduleId: true, title: true, timeLimitMin: true, maxAttempts: true, passingScore: true,
        orderIndex: true, showExplanations: true, _count: { select: { questions: true } },
      },
    }),
  ])

  const entries = [
    ...lessons.map((l) => ({
      type: 'lesson', id: l.id, key: `lesson:${l.id}`, moduleId: l.moduleId, orderIndex: l.orderIndex,
      title: l.title, minutes: l.durationMin, isBlocked: l.isBlocked, blockReason: l.blockReason,
    })),
    ...homeworks.map((h) => ({
      type: 'homework', id: h.id, key: `homework:${h.id}`, moduleId: h.moduleId, orderIndex: h.orderIndex,
      title: h.title, due: h.deadline, max: h.maxScore, answerFormats: homeworkFormats(h),
    })),
    ...tests.map((t) => ({
      type: 'test', id: t.id, key: `test:${t.id}`, moduleId: t.moduleId, orderIndex: t.orderIndex,
      title: t.title, timeLimitMin: t.timeLimitMin, maxAttempts: t.maxAttempts, passingScore: t.passingScore,
      showExplanations: t.showExplanations, questionsCount: t._count.questions,
    })),
  ]

  const groups = modules.map((m) => ({ id: m.id, title: m.title, items: [] }))
  const orphans = []
  for (const entry of entries) {
    const group = groups.find((g) => g.id === entry.moduleId)
    if (group) group.items.push(entry)
    else orphans.push(entry)
  }
  // Элементы без модуля (старые данные) собираем в общий раздел в конце
  if (orphans.length > 0) groups.push({ id: null, title: 'Материалы курса', items: orphans })

  const flat = []
  const result = groups.map((group, moduleIndex) => {
    group.items.sort(byOrder)
    const items = group.items.map((item) => ({ ...item, moduleIndex, moduleTitle: group.title }))
    flat.push(...items)
    return { id: group.id, number: moduleIndex + 1, title: group.title, items }
  })
  return { modules: result, items: flat }
}

/** Состояние студента по курсу: пройденные уроки, попытки тестов, сдачи ДЗ. */
export async function loadStudentState(prisma, studentId, courseId) {
  const [progress, attempts, submissions] = await Promise.all([
    prisma.lessonProgress.findMany({
      where: { studentId, completedAt: { not: null }, lesson: { courseId } },
      select: { lessonId: true, completedAt: true },
    }),
    prisma.testAttempt.findMany({
      where: { studentId, test: { courseId } },
      orderBy: { attemptNumber: 'asc' },
      select: {
        id: true, testId: true, attemptNumber: true, status: true, startedAt: true, finishedAt: true,
        score: true, passed: true, invalid: true, correctCount: true, totalCount: true,
      },
    }),
    prisma.submission.findMany({
      where: { studentId, homework: { courseId } },
      orderBy: { attempt: 'asc' },
      select: { id: true, homeworkId: true, attempt: true, status: true, grade: true, submittedAt: true, gradedAt: true },
    }),
  ])
  const group = (list, key) => {
    const map = new Map()
    for (const row of list) map.set(row[key], [...(map.get(row[key]) ?? []), row])
    return map
  }
  return {
    lessons: new Map(progress.map((p) => [p.lessonId, p.completedAt])),
    attempts: group(attempts, 'testId'),
    submissions: group(submissions, 'homeworkId'),
  }
}

/** Попытка идёт в зачёт: закончена и без нарушений. */
export const countsForProgress = (attempt) => attempt.status !== 'in_progress' && !attempt.invalid

/** Попытка тратит лимит maxAttempts: попытка с нарушением правил — нет. */
export const spendsAttempt = (attempt) => !attempt.invalid

export const lastSubmission = (state, hwId) => {
  const list = state.submissions.get(hwId) ?? []
  return list[list.length - 1] ?? null
}

export function isDone(state, item) {
  if (item.type === 'lesson') return state.lessons.has(item.id)
  if (item.type === 'test') return (state.attempts.get(item.id) ?? []).some((a) => countsForProgress(a) && a.passed)
  return lastSubmission(state, item.id)?.status === 'graded'
}

/** Элемент не мешает открытию следующего модуля: пройден, это ДЗ или тест без вопросов. */
const satisfied = (state, item) =>
  item.type === 'homework' || (item.type === 'test' && item.questionsCount === 0) || isDone(state, item)

export function isModuleUnlocked(structure, state, moduleIndex) {
  for (let i = 0; i < moduleIndex; i += 1) {
    if (structure.modules[i].items.some((item) => !satisfied(state, item))) return false
  }
  return true
}

/** Текущий элемент: первый непройденный урок или тест в открытом модуле. */
export function currentItem(structure, state) {
  return (
    structure.items.find(
      (item) =>
        item.type !== 'homework' &&
        !(item.type === 'test' && item.questionsCount === 0) &&
        isModuleUnlocked(structure, state, item.moduleIndex) &&
        !isDone(state, item),
    ) ?? null
  )
}

/**
 * Можно ли снять отметку «пройден» с урока: нельзя, если в последующих модулях
 * уже пройден материал/сдан тест или есть сдача ДЗ.
 */
export function canUndoLesson(structure, state, item) {
  return !structure.items.some(
    (other) =>
      other.moduleIndex > item.moduleIndex &&
      (isDone(state, other) || (other.type === 'homework' && (state.submissions.get(other.id) ?? []).length > 0)),
  )
}

export function courseProgress(structure, state) {
  const lessons = structure.items.filter((item) => item.type === 'lesson')
  const done = lessons.filter((item) => isDone(state, item)).length
  return { done, total: lessons.length, percent: lessons.length ? Math.round((done / lessons.length) * 100) : 0 }
}

export function isCourseCompleted(structure, state) {
  return structure.items.length > 0 && structure.items.every((item) => (item.type === 'test' && item.questionsCount === 0) || isDone(state, item))
}

/** Структура курса, размеченная состоянием студента (статусы, блокировки, попытки, сдачи). */
export function decorateForStudent(structure, state) {
  const current = currentItem(structure, state)
  const modules = structure.modules.map((module) => {
    const unlocked = isModuleUnlocked(structure, state, module.number - 1)
    const items = module.items.map((item) => {
      const done = isDone(state, item)
      const status = !unlocked ? 'locked' : done ? 'done' : current && current.key === item.key ? 'current' : 'todo'
      const base = { ...item, done, status, locked: !unlocked }
      if (item.type === 'test') {
        const attempts = state.attempts.get(item.id) ?? []
        const counted = attempts.filter(countsForProgress)
        const best = counted.reduce((acc, a) => (!acc || (a.score ?? 0) > (acc.score ?? 0) ? a : acc), null)
        return {
          ...base,
          attemptsUsed: attempts.filter(spendsAttempt).length,
          attemptsLeft: Math.max(0, item.maxAttempts - attempts.filter(spendsAttempt).length),
          passed: counted.some((a) => a.passed),
          bestScore: best?.score ?? null,
        }
      }
      if (item.type === 'homework') {
        const last = lastSubmission(state, item.id)
        const submissionStatus = last ? toUiSubmissionStatus(last.status) : 'none'
        return { ...base, submissionStatus, submissionLabel: SUBMISSION_STATUS_LABEL[submissionStatus], grade: last?.grade ?? null }
      }
      return base
    })
    return { ...module, unlocked, items }
  })
  return { modules, progress: courseProgress(structure, state), current: current ? { type: current.type, id: current.id, title: current.title } : null }
}

/**
 * Оценки студентов по оцениваемым элементам курса (ДЗ и тесты).
 * ДЗ — принятая работа (последняя со статусом graded), тест — лучшая зачитываемая попытка.
 * Возвращает Map<studentId, Map<itemKey, { score, max, ratio }>>.
 */
export async function loadGrades(prisma, courseId, studentIds) {
  const [submissions, attempts, homeworks] = await Promise.all([
    prisma.submission.findMany({
      where: { homework: { courseId }, studentId: { in: studentIds }, status: 'graded' },
      orderBy: { attempt: 'asc' },
      select: { homeworkId: true, studentId: true, grade: true },
    }),
    prisma.testAttempt.findMany({
      where: { test: { courseId }, studentId: { in: studentIds }, invalid: false, status: { not: 'in_progress' } },
      select: { testId: true, studentId: true, score: true, correctCount: true, totalCount: true },
    }),
    prisma.homework.findMany({ where: { courseId }, select: { id: true, maxScore: true } }),
  ])
  const max = new Map(homeworks.map((h) => [h.id, h.maxScore]))
  const result = new Map(studentIds.map((id) => [id, new Map()]))
  for (const s of submissions) {
    if (s.grade === null) continue
    const m = max.get(s.homeworkId)
    result.get(s.studentId).set(`homework:${s.homeworkId}`, { score: s.grade, max: m, ratio: ratio(s.grade, m) })
  }
  for (const a of attempts) {
    const total = a.totalCount ?? 0
    const correct = a.correctCount ?? Math.round(((a.score ?? 0) / 100) * total)
    const key = `test:${a.testId}`
    const prev = result.get(a.studentId).get(key)
    if (!prev || correct > prev.score) result.get(a.studentId).set(key, { score: correct, max: total, ratio: ratio(correct, total) })
  }
  return result
}

/** Среднее по выполненным работам (шкала 10) и статус 'low' | 'top' | null. */
export function summarizeGrades(grades) {
  const avg = averageScore([...grades.values()].map((g) => g.ratio))
  return { avg, avgStatus: avgStatus(avg), gradedCount: grades.size }
}

const pad = (n, size) => String(n).padStart(size, '0')

/**
 * Если курс пройден целиком — отмечает запись завершённой и выдаёт сертификат (один раз).
 * Возвращает сертификат или null.
 */
export async function syncCompletion(prisma, studentId, courseId) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId } },
    include: { certificate: true },
  })
  if (!enrollment || !ACTIVE_ENROLLMENT.includes(enrollment.status)) return null
  if (enrollment.certificate) return enrollment.certificate

  const structure = await loadStructure(prisma, courseId)
  const state = await loadStudentState(prisma, studentId, courseId)
  if (!isCourseCompleted(structure, state)) return null

  const grades = (await loadGrades(prisma, courseId, [studentId])).get(studentId)
  const { avg } = summarizeGrades(grades)
  const year = new Date().getFullYear()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const sequence = (await prisma.certificate.count()) + 1 + attempt
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: 'completed' } })
        return tx.certificate.create({
          data: {
            enrollmentId: enrollment.id,
            number: `LK-${year}-${pad(sequence, 5)}`,
            score: avg === null ? null : Math.round(avg * 10),
          },
        })
      })
    } catch (err) {
      if (err.code !== 'P2002') throw err
      if (await prisma.certificate.findUnique({ where: { enrollmentId: enrollment.id } })) return null
    }
  }
  return null
}
