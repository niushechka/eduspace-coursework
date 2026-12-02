// Маршруты студента: кабинет, запись на курсы, прогресс по урокам, тесты и попытки, сдача ДЗ,
// уведомления и сертификаты. Чтение — только своих данных (студент); преподаватель и админ
// читают тесты/попытки/ДЗ в рамках своих прав (владелец курса / все).
import express, { Router } from 'express'
import { badRequest, conflict, forbidden, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { requireCourseAccess, requireStudentEnrollment } from '../services/access.js'
import { assertFormatsAllowed, homeworkExtensions, homeworkFormats, TEXT_FIELD } from '../services/answerFormats.js'
import {
  finalizeAttempt, hasPassedTest, isExpired, notifyViolation, questionInclude,
  selectedMap, toAttemptQuestions, toAttemptSummary, toViolationDto,
} from '../services/attempts.js'
import {
  ACTIVE_ENROLLMENT, canUndoLesson, countsForProgress, spendsAttempt, courseProgress, decorateForStudent, isDone, isModuleUnlocked,
  lastSubmission, loadStructure, loadStudentState, syncCompletion, toUiSubmissionStatus, SUBMISSION_STATUS_LABEL,
} from '../services/curriculum.js'
import { courseInclude, toCourseDto } from '../services/dto.js'
import { contentDisposition, MAX_FILES, MAX_FILE_MB, parseUploadedFiles, toAttachmentDto } from '../services/files.js'
import {
  isStoredLessonVideo,
  publicVideoUrl,
  readStoredLessonVideo,
} from '../services/lessonVideo.js'
import { fullName, notify, toNotificationDto } from '../services/notifications.js'
import { INVALID_REASON, INVALID_STATUS_LABEL, INVALIDATING_TYPES, VIOLATION_TYPES, normalizeViolationType } from '../services/scoring.js'
import { submissionInclude, toSubmissionDto } from '../services/submissions.js'

const SHORT_STATUS = { pending: 'pending', active: 'enrolled', completed: 'enrolled' }
const enrollmentDto = (e) => ({
  id: e.id,
  courseId: e.courseId,
  status: e.status,
  // как в интерфейсе: enrolled — записан, pending — заявка на рассмотрении
  uiStatus: SHORT_STATUS[e.status] ?? null,
  createdAt: e.createdAt,
})

export function createStudentRouter({ prisma, config, authenticate, requireRole, uploadLimit }) {
  const router = Router()
  const student = [authenticate, requireRole('student')]
  const anyRole = [authenticate]
  const uploadBody = express.json({ limit: config.attachmentBodyLimit })

  /** Доступ студента к элементу курса: запись, существование и открытый модуль. */
  async function accessItem(studentId, courseId, type, itemId) {
    const enrollment = await requireStudentEnrollment(prisma, studentId, courseId)
    const structure = await loadStructure(prisma, courseId)
    const state = await loadStudentState(prisma, studentId, courseId)
    const item = structure.items.find((i) => i.type === type && i.id === itemId)
    if (!item) throw notFound('Материал недоступен')
    if (!isModuleUnlocked(structure, state, item.moduleIndex)) {
      throw forbidden('Материал откроется после прохождения предыдущих модулей', 'MODULE_LOCKED')
    }
    return { enrollment, structure, state, item }
  }

  // ------------------------------------------------------------------ кабинет

  router.get('/student/dashboard', ...student, async (req, res) => {
    const studentId = req.user.id
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId, status: { in: ['pending', ...ACTIVE_ENROLLMENT] }, course: { isBlocked: false } },
      include: { course: { include: courseInclude }, certificate: true },
      orderBy: { createdAt: 'asc' },
    })

    let pendingHomework = 0
    const courses = []
    for (const e of enrollments) {
      const entry = { enrollment: enrollmentDto(e), course: toCourseDto(e.course), certificate: e.certificate?.number ?? null }
      if (ACTIVE_ENROLLMENT.includes(e.status)) {
        const structure = await loadStructure(prisma, e.courseId)
        const state = await loadStudentState(prisma, studentId, e.courseId)
        const view = decorateForStudent(structure, state)
        entry.progress = view.progress
        entry.current = view.current
        pendingHomework += view.modules
          .flatMap((m) => m.items)
          .filter((i) => i.type === 'homework' && !i.locked && ['none', 'rework'].includes(i.submissionStatus)).length
      }
      courses.push(entry)
    }

    const weekAgo = new Date(Date.now() - 7 * 86_400_000)
    const activeIds = enrollments.filter((e) => ACTIVE_ENROLLMENT.includes(e.status)).map((e) => e.courseId)
    const [weeklyLessons, homeworks, submissions, gradedSubs, attempts, notifications, unread, certificates] = await Promise.all([
      prisma.lessonProgress.count({ where: { studentId, completedAt: { gte: weekAgo } } }),
      prisma.homework.findMany({
        where: { courseId: { in: activeIds }, deadline: { not: null } },
        include: { course: { select: { id: true, slug: true, title: true } } },
        orderBy: { deadline: 'asc' },
      }),
      prisma.submission.findMany({ where: { studentId, homework: { courseId: { in: activeIds } } }, orderBy: { attempt: 'asc' } }),
      prisma.submission.findMany({
        where: { studentId, gradedAt: { not: null }, status: { in: ['graded', 'needs_revision'] } },
        include: { homework: { select: { id: true, title: true, maxScore: true } } },
        orderBy: { gradedAt: 'desc' },
        take: 5,
      }),
      prisma.testAttempt.findMany({
        where: { studentId, status: { not: 'in_progress' } },
        include: { test: { select: { id: true, title: true } } },
        orderBy: { finishedAt: 'desc' },
        take: 5,
      }),
      prisma.notification.findMany({ where: { userId: studentId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.notification.count({ where: { userId: studentId, readAt: null } }),
      prisma.certificate.count({ where: { enrollment: { studentId } } }),
    ])

    const now = Date.now()
    const deadlines = homeworks
      .filter((h) => {
        const last = [...submissions].reverse().find((s) => s.homeworkId === h.id)
        return !last || last.status === 'needs_revision'
      })
      .slice(0, 5)
      .map((h) => ({
        homeworkId: h.id,
        title: h.title,
        course: { id: h.course.id, slug: h.course.slug, title: h.course.title },
        dueAt: h.deadline,
        overdue: h.deadline.getTime() < now,
      }))

    const recentGrades = [
      ...gradedSubs.map((s) => ({
        type: 'homework',
        title: s.homework.title,
        score: s.grade,
        max: s.homework.maxScore,
        note: s.teacherComment ?? '',
        status: toUiSubmissionStatus(s.status),
        at: s.gradedAt,
      })),
      ...attempts.map((a) => ({
        type: 'test',
        title: a.test.title,
        score: a.invalid ? null : a.correctCount,
        max: a.totalCount,
        note: a.invalid ? INVALID_STATUS_LABEL : `Попытка ${a.attemptNumber}`,
        status: a.invalid ? 'invalid' : a.passed ? 'passed' : 'failed',
        at: a.finishedAt,
      })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 5)

    res.json({
      stats: {
        activeCourses: courses.filter((c) => c.enrollment.uiStatus === 'enrolled').length,
        weeklyLessons,
        pendingHomework,
        certificates,
      },
      courses,
      deadlines,
      recentGrades,
      notifications: notifications.map(toNotificationDto),
      unreadNotifications: unread,
    })
  })

  router.get('/student/courses', ...student, async (req, res) => {
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: req.user.id, status: { notIn: ['cancelled'] } },
      include: { course: { include: courseInclude } },
      orderBy: { createdAt: 'asc' },
    })
    const items = []
    for (const e of enrollments) {
      const entry = { enrollment: enrollmentDto(e), course: toCourseDto(e.course) }
      if (ACTIVE_ENROLLMENT.includes(e.status) && !e.course.isBlocked) {
        const view = decorateForStudent(await loadStructure(prisma, e.courseId), await loadStudentState(prisma, req.user.id, e.courseId))
        entry.progress = view.progress
        entry.current = view.current
      }
      items.push(entry)
    }
    res.json({ items })
  })

  router.get('/student/courses/:id', ...student, async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw notFound('Курс не найден')
    const enrollment = await requireStudentEnrollment(prisma, req.user.id, id)
    const course = await prisma.course.findUnique({ where: { id }, include: courseInclude })
    const view = decorateForStudent(await loadStructure(prisma, id), await loadStudentState(prisma, req.user.id, id))
    res.json({ course: toCourseDto(course), enrollment: enrollmentDto(enrollment), ...view })
  })

  // ------------------------------------------------------------------ запись на курс

  router.post('/enrollments', ...student, async (req, res) => {
    const courseId = toId(req.body?.courseId)
    if (!courseId) throw badRequest('Укажите курс', { courseId: 'Обязательное поле' })
    const course = await prisma.course.findFirst({
      where: { id: courseId, isBlocked: false, status: 'published' },
      include: { teacher: true },
    })
    if (!course) throw notFound('Курс не найден')

    const existing = await prisma.enrollment.findUnique({ where: { courseId_studentId: { courseId, studentId: req.user.id } } })
    if (existing) {
      if (existing.status === 'pending') throw conflict('Заявка на этот курс уже подана', undefined, 'ALREADY_REQUESTED')
      if (ACTIVE_ENROLLMENT.includes(existing.status)) throw conflict('Вы уже записаны на этот курс', undefined, 'ALREADY_ENROLLED')
      if (existing.status === 'expelled') throw forbidden('Вы исключены из этого курса', 'EXPELLED')
    }
    // отменённая или отклонённая запись возвращается в «заявку»
    const enrollment = existing
      ? await prisma.enrollment.update({ where: { id: existing.id }, data: { status: 'pending' } })
      : await prisma.enrollment.create({ data: { courseId, studentId: req.user.id, status: 'pending' } })

    const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: { firstName: true, lastName: true, middleName: true } })
    await notify(prisma, course.teacherId, {
      kind: 'enrollment',
      title: `Новая заявка на курс «${course.title}»: ${fullName(me)}`,
      link: `/teacher/courses/${course.id}/students`,
    })
    res.status(201).json({ enrollment: enrollmentDto(enrollment) })
  })

  const cancelEnrollment = async (req, res) => {
    const courseId = toId(req.params.courseId ?? req.body?.courseId ?? req.query.courseId)
    if (!courseId) throw badRequest('Укажите курс', { courseId: 'Обязательное поле' })
    const existing = await prisma.enrollment.findUnique({ where: { courseId_studentId: { courseId, studentId: req.user.id } } })
    if (!existing || !['pending', 'active'].includes(existing.status)) throw notFound('Запись на курс не найдена')
    const enrollment = await prisma.enrollment.update({ where: { id: existing.id }, data: { status: 'cancelled' } })
    res.json({ enrollment: enrollmentDto(enrollment) })
  }
  router.delete('/enrollments/:courseId', ...student, cancelEnrollment)
  router.delete('/enrollments', ...student, cancelEnrollment)

  // ------------------------------------------------------------------ уроки

  router.get('/lessons/:id', ...anyRole, async (req, res) => {
    const id = toId(req.params.id)
    const lesson = id && (await prisma.lesson.findUnique({ where: { id }, include: { course: true, module: true } }))
    if (!lesson) throw notFound('Урок не найден')
    const dto = {
      id: lesson.id,
      courseId: lesson.courseId,
      moduleTitle: lesson.module?.title ?? null,
      title: lesson.title,
      content: lesson.content ?? '',
      minutes: lesson.durationMin,
      videoUrl: publicVideoUrl(lesson),
      hasUploadedVideo: isStoredLessonVideo(lesson.videoUrl),
      isBlocked: lesson.isBlocked,
    }
    if (req.user.role !== 'student') {
      await requireCourseAccess(prisma, req.user, lesson.course)
      return res.json({ lesson: dto })
    }
    const { structure, state, item } = await accessItem(req.user.id, lesson.courseId, 'lesson', id)
    const index = structure.items.findIndex((i) => i.key === item.key)
    const link = (i) => (i ? { type: i.type, id: i.id, title: i.title } : null)
    res.json({
      lesson: { ...dto, done: isDone(state, item), canUndo: canUndoLesson(structure, state, item) },
      course: { id: lesson.course.id, slug: lesson.course.slug, title: lesson.course.title },
      prev: link(structure.items[index - 1]),
      next: link(structure.items[index + 1]),
      progress: courseProgress(structure, state),
    })
  })

  /** Отдача загруженного видео урока (только для записанных / владельца / админа). */
  router.get('/lessons/:id/video', ...anyRole, async (req, res) => {
    const id = toId(req.params.id)
    const lesson = id && (await prisma.lesson.findUnique({ where: { id }, include: { course: true } }))
    if (!lesson || !isStoredLessonVideo(lesson.videoUrl)) throw notFound('Видео не найдено')
    if (req.user.role === 'student') {
      await accessItem(req.user.id, lesson.courseId, 'lesson', id)
    } else {
      await requireCourseAccess(prisma, req.user, lesson.course)
    }
    let file
    try {
      file = await readStoredLessonVideo(config, lesson)
    } catch (err) {
      if (err?.code === 'ENOENT') throw notFound('Видео не найдено')
      throw err
    }
    if (!file) throw notFound('Видео не найдено')
    res.set({
      'Content-Type': file.mimeType,
      'Content-Length': String(file.data.length),
      'Content-Disposition': contentDisposition('inline', file.name),
      'Accept-Ranges': 'none',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(file.data)
  })

  router.post('/lessons/:id/progress', ...student, async (req, res) => {
    const id = toId(req.params.id)
    const lesson = id && (await prisma.lesson.findUnique({ where: { id }, select: { id: true, courseId: true } }))
    if (!lesson) throw notFound('Урок не найден')
    const { structure } = await accessItem(req.user.id, lesson.courseId, 'lesson', id)
    await prisma.lessonProgress.upsert({
      where: { lessonId_studentId: { lessonId: id, studentId: req.user.id } },
      update: {},
      create: { lessonId: id, studentId: req.user.id, completedAt: new Date() },
    })
    // upsert не трогает completedAt у «снятой» отметки без даты — на всякий случай
    await prisma.lessonProgress.updateMany({ where: { lessonId: id, studentId: req.user.id, completedAt: null }, data: { completedAt: new Date() } })
    const state = await loadStudentState(prisma, req.user.id, lesson.courseId)
    const certificate = await syncCompletion(prisma, req.user.id, lesson.courseId)
    res.json({ lessonId: id, done: true, progress: courseProgress(structure, state), certificate: certificate?.number ?? null })
  })

  router.delete('/lessons/:id/progress', ...student, async (req, res) => {
    const id = toId(req.params.id)
    const lesson = id && (await prisma.lesson.findUnique({ where: { id }, select: { id: true, courseId: true } }))
    if (!lesson) throw notFound('Урок не найден')
    const { structure, state, item } = await accessItem(req.user.id, lesson.courseId, 'lesson', id)
    if (isDone(state, item)) {
      if (!canUndoLesson(structure, state, item)) {
        throw conflict('Нельзя снять отметку: следующий материал уже пройден или сдан', undefined, 'CANNOT_UNDO')
      }
      await prisma.lessonProgress.deleteMany({ where: { lessonId: id, studentId: req.user.id } })
    }
    const next = await loadStudentState(prisma, req.user.id, lesson.courseId)
    res.json({ lessonId: id, done: false, progress: courseProgress(structure, next) })
  })

  // ------------------------------------------------------------------ тесты и попытки

  const testWithCourse = async (id) =>
    id &&
    prisma.test.findUnique({
      where: { id },
      include: { course: true, questions: questionInclude, module: true },
    })

  const testDto = (t) => ({
    id: t.id,
    courseId: t.courseId,
    title: t.title,
    description: t.description,
    timeLimitMin: t.timeLimitMin,
    maxAttempts: t.maxAttempts,
    passingScore: t.passingScore,
    questionsCount: t.questions.length,
    showExplanations: t.showExplanations,
  })

  router.get('/tests/:id', ...anyRole, async (req, res) => {
    const test = await testWithCourse(toId(req.params.id))
    if (!test) throw notFound('Тест не найден')
    if (req.user.role !== 'student') {
      await requireCourseAccess(prisma, req.user, test.course)
      return res.json({
        test: {
          ...testDto(test),
          questions: test.questions.map((q) => ({
            id: q.id, text: q.text, kind: q.questionType, points: q.points, explanation: q.explanation,
            options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.isCorrect })),
          })),
        },
      })
    }
    const { state } = await accessItem(req.user.id, test.courseId, 'test', test.id)
    const attempts = state.attempts.get(test.id) ?? []
    const counted = attempts.filter(countsForProgress)
    const best = counted.reduce((acc, a) => (!acc || (a.score ?? 0) > (acc.score ?? 0) ? a : acc), null)
    // попытки с нарушением правил не тратят лимит
    const used = attempts.filter(spendsAttempt).length
    res.json({
      test: testDto(test),
      attempts: attempts.map((a) => toAttemptSummary(a, test, { forStudent: true })),
      used,
      left: Math.max(0, test.maxAttempts - used),
      passed: counted.some((a) => a.passed),
      best: best ? toAttemptSummary(best, test, { forStudent: true }) : null,
      canStart: test.questions.length > 0 && used < test.maxAttempts && !counted.some((a) => a.passed),
    })
  })

  router.post('/tests/:id/attempts', ...student, async (req, res) => {
    const test = await testWithCourse(toId(req.params.id))
    if (!test) throw notFound('Тест не найден')
    await accessItem(req.user.id, test.courseId, 'test', test.id)
    if (test.questions.length === 0) throw conflict('В тесте пока нет вопросов', undefined, 'NO_QUESTIONS')

    // незавершённая попытка: продолжаем, а если время вышло — закрываем как просроченную
    const open = await prisma.testAttempt.findFirst({ where: { testId: test.id, studentId: req.user.id, status: 'in_progress' } })
    if (open) {
      if (!isExpired(open, test)) {
        const answers = await prisma.attemptAnswer.findMany({ where: { attemptId: open.id } })
        return res.json({
          attempt: toAttemptSummary(open, test, { forStudent: true }),
          test: testDto(test),
          questions: toAttemptQuestions(test.questions, selectedMap(answers), { reveal: false }),
          resumed: true,
        })
      }
      await finalizeAttempt(prisma, open.id, { timedOut: true })
    }

    // тест уже сдан (есть зачтённая действительная попытка) — пересдача не предусмотрена
    if (await hasPassedTest(prisma, req.user.id, test.id)) {
      throw conflict('Тест уже пройден — повторное прохождение недоступно', undefined, 'TEST_ALREADY_PASSED')
    }

    const previous = await prisma.testAttempt.aggregate({
      where: { testId: test.id, studentId: req.user.id },
      _max: { attemptNumber: true },
    })
    const spent = await prisma.testAttempt.count({ where: { testId: test.id, studentId: req.user.id, invalid: false } })
    if (spent >= test.maxAttempts) {
      throw conflict(`Использованы все попытки (${test.maxAttempts})`, undefined, 'ATTEMPTS_EXHAUSTED')
    }
    let attempt
    try {
      attempt = await prisma.testAttempt.create({
        data: { testId: test.id, studentId: req.user.id, attemptNumber: (previous._max.attemptNumber ?? 0) + 1, totalCount: test.questions.length },
      })
    } catch (err) {
      if (err.code === 'P2002') throw conflict('Попытка уже начата. Обновите страницу', undefined, 'ATTEMPT_IN_PROGRESS')
      throw err
    }
    res.status(201).json({
      attempt: toAttemptSummary(attempt, test, { forStudent: true }),
      test: testDto(test),
      questions: toAttemptQuestions(test.questions, new Map(), { reveal: false }),
      resumed: false,
    })
  })

  /** Своя попытка студента (иначе 404). */
  const ownAttempt = async (req, include = {}) => {
    const id = toId(req.params.id)
    const attempt = id && (await prisma.testAttempt.findFirst({ where: { id, studentId: req.user.id }, include }))
    if (!attempt) throw notFound('Попытка не найдена')
    return attempt
  }

  /** Сохраняет ответы [{ questionId, optionIds, timeSec? }] в открытой попытке. */
  async function saveAnswers(attempt, test, list) {
    if (!Array.isArray(list) || list.length === 0) throw badRequest('Передайте ответы', { answers: 'Нет данных' })
    const rows = []
    const times = { ...(attempt.questionTimes ?? {}) }
    const questionIds = []
    for (const entry of list) {
      const question = test.questions.find((q) => q.id === toId(entry?.questionId))
      if (!question) throw badRequest('Вопрос не относится к этому тесту', { questionId: String(entry?.questionId) })
      const optionIds = Array.isArray(entry.optionIds) ? [...new Set(entry.optionIds.map(toId))] : null
      if (!optionIds || optionIds.some((o) => !question.options.some((opt) => opt.id === o))) {
        throw badRequest('Некорректные варианты ответа', { optionIds: 'Варианты должны относиться к вопросу' })
      }
      if (question.questionType === 'single' && optionIds.length > 1) {
        throw badRequest('В этом вопросе можно выбрать только один вариант', { optionIds: 'Один вариант' })
      }
      questionIds.push(question.id)
      for (const optionId of optionIds) rows.push({ attemptId: attempt.id, questionId: question.id, optionId })
      const sec = Number(entry.timeSec)
      if (Number.isFinite(sec) && sec >= 0) times[question.id] = Math.min(Math.round(sec), 86_400)
    }
    await prisma.$transaction([
      prisma.attemptAnswer.deleteMany({ where: { attemptId: attempt.id, questionId: { in: questionIds } } }),
      prisma.attemptAnswer.createMany({ data: rows, skipDuplicates: true }),
      prisma.testAttempt.update({ where: { id: attempt.id }, data: { questionTimes: times } }),
    ])
  }

  const answersFromBody = (body) => (Array.isArray(body?.answers) ? body.answers : body?.questionId !== undefined ? [body] : null)

  router.post('/attempts/:id/answers', ...student, async (req, res) => {
    const attempt = await ownAttempt(req, { test: { include: { questions: questionInclude } } })
    if (attempt.status !== 'in_progress') throw conflict('Попытка уже завершена', undefined, 'ATTEMPT_CLOSED')
    if (isExpired(attempt, attempt.test)) {
      await finalizeAttempt(prisma, attempt.id, { timedOut: true })
      throw conflict('Время на тест истекло', undefined, 'ATTEMPT_CLOSED')
    }
    await saveAnswers(attempt, attempt.test, answersFromBody(req.body))
    res.json({ saved: true })
  })

  router.post('/attempts/:id/finish', ...student, async (req, res) => {
    const attempt = await ownAttempt(req, { test: { include: { questions: questionInclude } } })
    if (attempt.status === 'in_progress') {
      const expired = isExpired(attempt, attempt.test)
      // ответы, пришедшие вместе с завершением, принимаем только пока время не вышло
      if (!expired && answersFromBody(req.body)) await saveAnswers(attempt, attempt.test, answersFromBody(req.body))
      await finalizeAttempt(prisma, attempt.id, { timedOut: expired })
    }
    res.json(await attemptView(req.user, attempt.id))
  })

  router.post('/attempts/:id/violations', ...student, async (req, res) => {
    const attempt = await ownAttempt(req, {
      test: { include: { course: { select: { id: true, title: true, teacherId: true } } } },
      student: { select: { id: true, firstName: true, lastName: true, middleName: true } },
    })
    const type = normalizeViolationType(req.body?.type)
    if (!VIOLATION_TYPES.includes(type)) {
      throw badRequest('Неизвестный тип нарушения', { type: `Допустимо: ${VIOLATION_TYPES.join(', ')}` })
    }
    const at = req.body?.at ? new Date(req.body.at) : new Date()
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) throw badRequest('Некорректное время события', { at: 'ISO-дата, не из будущего' })
    const intOrNull = (value, max) => {
      if (value === undefined || value === null) return null
      const n = Number(value)
      if (!Number.isInteger(n) || n < 0 || n > max) throw badRequest('Некорректное числовое поле')
      return n
    }
    const durationAwayMs = intOrNull(req.body?.durationAwayMs, 86_400_000)
    const atQuestionIndex = intOrNull(req.body?.atQuestionIndex, 10_000)
    const invalid = INVALIDATING_TYPES.has(type)

    const existing = await prisma.testViolation.findUnique({ where: { attemptId_at_type: { attemptId: attempt.id, at, type } } })
    if (existing) {
      // повтор того же события (например, дополненного длительностью отсутствия) обновляет запись
      const updated = await prisma.testViolation.update({
        where: { id: existing.id },
        data: { durationAwayMs: durationAwayMs ?? existing.durationAwayMs },
      })
      return res.json({ violation: toViolationDto(updated), attemptInvalid: attempt.invalid })
    }
    if (attempt.status !== 'in_progress') throw conflict('Попытка уже завершена', undefined, 'ATTEMPT_CLOSED')

    const before = await prisma.testViolation.count({ where: { attemptId: attempt.id } })
    const violation = await prisma.testViolation.create({
      data: { attemptId: attempt.id, type, at, durationAwayMs, atQuestionIndex, invalid },
    })
    const becameInvalid = invalid && !attempt.invalid
    if (becameInvalid) {
      await prisma.testAttempt.update({ where: { id: attempt.id }, data: { invalid: true, invalidReason: INVALID_REASON } })
    }
    if (before === 0 || becameInvalid) await notifyViolation(prisma, attempt, attempt.student, attempt.test)
    res.status(201).json({ violation: toViolationDto(violation), attemptInvalid: attempt.invalid || invalid })
  })

  /**
   * Полное представление попытки для пользователя. Студент видит свои ответы; верные варианты,
   * признак верности и пояснения — только если по тесту уже есть зачтённая попытка.
   * Недействительная попытка (нарушение правил) — студенту вопросы и ответы не отдаются.
   * Преподаватель (владелец курса) и админ видят всё, включая нарушения и время по вопросам.
   */
  async function attemptView(user, attemptId) {
    const attempt = await prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        answers: true,
        violations: { orderBy: { at: 'asc' } },
        test: { include: { course: true, questions: questionInclude } },
        student: { select: { id: true, firstName: true, lastName: true, middleName: true, email: true } },
      },
    })
    if (!attempt) throw notFound('Попытка не найдена')
    const selected = selectedMap(attempt.answers)
    const summary = toAttemptSummary(attempt, attempt.test, { forStudent: user.role === 'student' })

    if (user.role === 'student') {
      if (attempt.studentId !== user.id) throw notFound('Попытка не найдена')
      // при нарушении правил разбор закрыт целиком — ни текстов вопросов, ни выбранных ответов
      if (attempt.invalid) {
        return {
          attempt: summary,
          test: testDto(attempt.test),
          questions: [],
          reviewAvailable: false,
          violations: attempt.violations.map(toViolationDto),
        }
      }
      const reveal = attempt.status !== 'in_progress' && (await hasPassedTest(prisma, user.id, attempt.testId))
      return {
        attempt: summary,
        test: testDto(attempt.test),
        questions: toAttemptQuestions(attempt.test.questions, selected, { reveal, showExplanations: attempt.test.showExplanations }),
        reviewAvailable: reveal,
        violations: attempt.violations.map(toViolationDto),
      }
    }
    await requireCourseAccess(prisma, user, attempt.test.course)
    return {
      attempt: { ...summary, questionTimes: attempt.questionTimes ?? {} },
      student: { id: attempt.student.id, name: fullName(attempt.student), email: attempt.student.email },
      test: testDto(attempt.test),
      questions: toAttemptQuestions(attempt.test.questions, selected, { reveal: true }),
      reviewAvailable: true,
      violations: attempt.violations.map(toViolationDto),
    }
  }

  router.get('/attempts/:id', ...anyRole, async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw notFound('Попытка не найдена')
    res.json(await attemptView(req.user, id))
  })

  // ------------------------------------------------------------------ домашние задания

  const homeworkDto = (h, extra = {}) => ({
    id: h.id,
    courseId: h.courseId,
    title: h.title,
    description: h.description ?? '',
    due: h.deadline,
    max: h.maxScore,
    requirements: h.requirements,
    answerFormats: homeworkFormats(h),
    accept: homeworkExtensions(h).map((e) => `.${e}`),
    maxSizeMb: MAX_FILE_MB,
    maxFiles: MAX_FILES,
    ...extra,
  })

  router.get('/homeworks/:id', ...anyRole, async (req, res) => {
    const id = toId(req.params.id)
    const homework = id && (await prisma.homework.findUnique({ where: { id }, include: { course: true, module: true } }))
    if (!homework) throw notFound('Задание не найдено')
    const materials = await prisma.attachment.findMany({
      where: { homeworkId: id, submissionId: null },
      orderBy: { id: 'asc' },
      select: { id: true, homeworkId: true, submissionId: true, name: true, size: true, mimeType: true, createdAt: true },
    })
    const base = { materials: materials.map(toAttachmentDto) }
    if (req.user.role !== 'student') {
      await requireCourseAccess(prisma, req.user, homework.course)
      return res.json({ homework: homeworkDto(homework), ...base })
    }
    const { state } = await accessItem(req.user.id, homework.courseId, 'homework', id)
    const submissions = await prisma.submission.findMany({
      where: { homeworkId: id, studentId: req.user.id },
      include: submissionInclude,
      orderBy: { attempt: 'asc' },
    })
    const teacher = await prisma.user.findUnique({ where: { id: homework.course.teacherId }, select: { firstName: true, lastName: true } })
    const last = lastSubmission(state, id)
    const status = last ? toUiSubmissionStatus(last.status) : 'none'
    res.json({
      homework: homeworkDto(homework, { moduleTitle: homework.module?.title ?? null }),
      status,
      statusLabel: SUBMISSION_STATUS_LABEL[status],
      accepted: status === 'accepted',
      submissions: submissions.map((s) => toSubmissionDto(s, { max: homework.maxScore, teacher: `${teacher.firstName} ${teacher.lastName}` })),
      ...base,
    })
  })

  router.post('/homeworks/:id/submission', authenticate, requireRole('student'), uploadLimit, uploadBody, async (req, res) => {
    const id = toId(req.params.id)
    const homework = id && (await prisma.homework.findUnique({ where: { id }, include: { course: { include: { teacher: true } } } }))
    if (!homework) throw notFound('Задание не найдено')
    const { state } = await accessItem(req.user.id, homework.courseId, 'homework', id)

    const last = lastSubmission(state, id)
    if (last?.status === 'graded') throw conflict('Работа уже принята — повторная отправка не нужна', undefined, 'ALREADY_ACCEPTED')

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : ''
    if (content.length > 5000) throw badRequest('Комментарий слишком длинный', { content: 'Не более 5000 символов' })
    // формат ответа должен быть разрешён преподавателем для этого задания
    const sentFiles = req.body?.files !== undefined && !(Array.isArray(req.body.files) && req.body.files.length === 0)
    const fileNames = Array.isArray(req.body?.files) ? req.body.files.map((f) => f?.name) : []
    assertFormatsAllowed(homework, { hasText: content.length > 0, hasFiles: sentFiles, fileNames })
    // расширения проверены по категориям выше; собственный список accept ДЗ (если задан) сужает выбор ещё сильнее
    const files =
      req.body?.files === undefined
        ? []
        : parseUploadedFiles(req.body.files, {
            extraAllowed: homework.accept.length > 0 ? homework.accept : homeworkExtensions(homework),
          })
    if (!content && files.length === 0) {
      const formats = homeworkFormats(homework)
      if (formats.length === 1) {
        throw formats[0] === TEXT_FIELD
          ? badRequest('Введите текстовый ответ', { content: 'Введите ответ' })
          : badRequest('Прикрепите файл', { files: 'Нужен хотя бы один файл' })
      }
      throw badRequest('Прикрепите файл или добавьте текстовый ответ', { files: 'Нужен хотя бы один файл' })
    }

    const attempt = ((await prisma.submission.aggregate({ where: { homeworkId: id, studentId: req.user.id }, _max: { attempt: true } }))._max.attempt ?? 0) + 1
    const submission = await prisma.$transaction(async (tx) => {
      // новая сдача заменяет предыдущую, ещё не проверенную
      await tx.submission.updateMany({ where: { homeworkId: id, studentId: req.user.id, status: 'submitted' }, data: { status: 'replaced' } })
      return tx.submission.create({
        data: {
          homeworkId: id,
          studentId: req.user.id,
          attempt,
          content: content || null,
          attachments: { create: files.map((f) => ({ homeworkId: id, uploadedById: req.user.id, ...f })) },
        },
        include: submissionInclude,
      })
    })
    const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: { firstName: true, lastName: true, middleName: true } })
    await notify(prisma, homework.course.teacherId, {
      kind: 'submission',
      title: `Новая работа: ${fullName(me)} — «${homework.title}», попытка ${attempt}`,
      link: '/teacher/review',
    })
    res.status(201).json({
      submission: toSubmissionDto(submission, { max: homework.maxScore, teacher: `${homework.course.teacher.firstName} ${homework.course.teacher.lastName}` }),
    })
  })

  // ------------------------------------------------------------------ уведомления

  router.get('/notifications', ...anyRole, async (req, res) => {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30))
    const where = { userId: req.user.id }
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ])
    res.json({ items: items.map(toNotificationDto), unread })
  })

  router.post('/notifications/read-all', ...anyRole, async (req, res) => {
    const { count } = await prisma.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } })
    res.json({ updated: count })
  })

  router.post('/notifications/:id/read', ...anyRole, async (req, res) => {
    const id = toId(req.params.id)
    const found = id && (await prisma.notification.findFirst({ where: { id, userId: req.user.id } }))
    if (!found) throw notFound('Уведомление не найдено')
    const notification = found.readAt ? found : await prisma.notification.update({ where: { id }, data: { readAt: new Date() } })
    res.json({ notification: toNotificationDto(notification) })
  })

  // ------------------------------------------------------------------ сертификаты

  const certificateDto = (c) => ({
    number: c.number,
    courseId: c.enrollment.courseId,
    course: c.enrollment.course.slug,
    courseTitle: c.enrollment.course.title,
    student: fullName(c.enrollment.student),
    teacher: `${c.enrollment.course.teacher.firstName} ${c.enrollment.course.teacher.lastName}`,
    issuedAt: c.issuedAt,
    score: c.score,
  })
  const certificateInclude = { enrollment: { include: { student: true, course: { include: { teacher: true } } } } }

  router.get('/student/certificates', ...student, async (req, res) => {
    const items = await prisma.certificate.findMany({
      where: { enrollment: { studentId: req.user.id } },
      include: certificateInclude,
      orderBy: { issuedAt: 'desc' },
    })
    res.json({ items: items.map(certificateDto) })
  })

  // Публичная проверка сертификата по номеру
  router.get('/certificates/:number', async (req, res) => {
    const certificate = await prisma.certificate.findUnique({
      where: { number: String(req.params.number).trim().toUpperCase() },
      include: certificateInclude,
    })
    if (!certificate) throw notFound('Сертификат с таким номером не найден', 'CERTIFICATE_NOT_FOUND')
    res.json({ certificate: certificateDto(certificate) })
  })

  return router
}

