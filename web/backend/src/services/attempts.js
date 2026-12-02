// Попытки тестов: срок, проверка на сервере, представление для студента и преподавателя.
// Правильные ответы и пояснения студенту не отдаются, пока у него нет зачтённой попытки по этому тесту.
// Недействительная попытка (invalid): студенту не отдаются ни вопросы, ни выбранные ответы.
import { gradeAttempt, INVALID_REASON, INVALID_STATUS_LABEL, isPassed } from './scoring.js'
import { fullName } from './names.js'
import { notify } from './notifications.js'
import { syncCompletion } from './curriculum.js'

/** Запас времени на сетевую задержку при завершении по таймеру. */
export const ATTEMPT_GRACE_MS = 30_000

export const attemptExpiresAt = (attempt, test) =>
  test.timeLimitMin ? new Date(attempt.startedAt.getTime() + test.timeLimitMin * 60_000) : null

export const isExpired = (attempt, test, now = new Date()) => {
  const expires = attemptExpiresAt(attempt, test)
  return expires !== null && now.getTime() > expires.getTime() + ATTEMPT_GRACE_MS
}

export const questionInclude = { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } }

/** Выбранные варианты попытки: Map<questionId, Set<optionId>>. */
export const selectedMap = (answers) => {
  const map = new Map()
  for (const a of answers) {
    if (!map.has(a.questionId)) map.set(a.questionId, new Set())
    map.get(a.questionId).add(a.optionId)
  }
  return map
}

/**
 * Завершает попытку: проверяет ответы, считает процент, определяет зачёт.
 * Повторный вызов безопасен — возвращает уже сохранённый результат. timedOut — истёк срок.
 */
export async function finalizeAttempt(prisma, attemptId, { timedOut = false } = {}) {
  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: {
      answers: true,
      student: { select: { id: true, firstName: true, lastName: true, middleName: true } },
      test: { include: { questions: questionInclude, course: { select: { id: true, title: true, teacherId: true } } } },
    },
  })
  if (!attempt || attempt.status !== 'in_progress') return attempt

  const graded = gradeAttempt(attempt.test.questions, selectedMap(attempt.answers))
  const passed = isPassed(graded.score, attempt.test.passingScore, attempt.invalid)
  const claimed = await prisma.testAttempt.updateMany({
    where: { id: attemptId, status: 'in_progress' },
    data: {
      status: timedOut ? 'timed_out' : 'finished',
      finishedAt: new Date(),
      score: graded.score,
      correctCount: graded.correctCount,
      totalCount: graded.total,
      passed,
      // недействительная попытка всегда с причиной
      invalidReason: attempt.invalid ? (attempt.invalidReason ?? INVALID_REASON) : null,
    },
  })
  if (claimed.count === 1 && passed) await syncCompletion(prisma, attempt.studentId, attempt.test.courseId)
  return prisma.testAttempt.findUnique({ where: { id: attemptId } })
}

/** Сводка попытки (без вопросов): общая для студента и преподавателя. */
export function toAttemptSummary(attempt, test, { forStudent = false } = {}) {
  // студенту балл недействительной попытки не показываем: она нигде не учитывается
  const hideScore = forStudent && attempt.invalid
  const finished = attempt.finishedAt ?? null
  const durationSec = finished ? Math.max(0, Math.round((finished - attempt.startedAt) / 1000)) : null
  return {
    id: attempt.id,
    testId: attempt.testId,
    n: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    finishedAt: finished,
    expiresAt: test ? attemptExpiresAt(attempt, test) : null,
    durationSec,
    score: hideScore ? null : attempt.score,
    correct: hideScore ? null : attempt.correctCount,
    total: attempt.totalCount,
    counted: attempt.status !== 'in_progress' && !attempt.invalid,
    passed: attempt.passed && !attempt.invalid,
    invalid: attempt.invalid,
    invalidReason: attempt.invalid ? (attempt.invalidReason ?? INVALID_REASON) : null,
    statusLabel: attempt.invalid ? INVALID_STATUS_LABEL : attempt.status === 'in_progress' ? 'В процессе' : attempt.passed ? 'Зачтено' : 'Не зачтено',
  }
}

export const toViolationDto = (v) => ({
  id: v.id,
  attemptId: v.attemptId,
  type: v.type,
  at: v.at,
  durationAwayMs: v.durationAwayMs,
  atQuestionIndex: v.atQuestionIndex,
  invalid: v.invalid,
})

/** Студент уже прошёл этот тест (есть зачтённая действительная попытка) — можно показать разбор. */
export async function hasPassedTest(prisma, studentId, testId) {
  return (await prisma.testAttempt.count({ where: { studentId, testId, passed: true, invalid: false, status: { not: 'in_progress' } } })) > 0
}

/**
 * Вопросы попытки. reveal = false — только текст и варианты (isCorrect, пояснения нет).
 * reveal = true — добавляются верные варианты, признак верного ответа и пояснение.
 */
export function toAttemptQuestions(questions, selected, { reveal, showExplanations = true }) {
  return questions.map((q) => {
    const chosen = selected.get(q.id) ?? new Set()
    const base = {
      id: q.id,
      text: q.text,
      kind: q.questionType,
      points: q.points,
      options: q.options.map((o) => ({
        id: o.id,
        text: o.text,
        selected: chosen.has(o.id),
        ...(reveal ? { isCorrect: o.isCorrect } : {}),
      })),
    }
    if (!reveal) return base
    const right = q.options.filter((o) => o.isCorrect).map((o) => o.id)
    return {
      ...base,
      correct: right.length === chosen.size && right.every((id) => chosen.has(id)),
      explanation: showExplanations ? q.explanation : null,
    }
  })
}

/** Уведомление преподавателю о нарушении на тесте. */
export async function notifyViolation(prisma, attempt, student, test) {
  await notify(prisma, test.course.teacherId, {
    kind: 'violation',
    title: `Нарушение на тесте: ${fullName(student)} — ${test.title}`,
    body: test.course.title,
    link: `/teacher/students/${student.id}?course=${test.course.id}`,
  })
}
