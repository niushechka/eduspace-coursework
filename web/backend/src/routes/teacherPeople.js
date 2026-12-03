// Кабинет преподавателя: студенты курса, заявки, страница студента, журнал, проверка работ, нарушения, уведомления.
import { Router } from 'express'
import { badRequest, conflict, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { toAttemptSummary, toViolationDto } from '../services/attempts.js'
import { loadGrades, loadStructure, loadStudentState, summarizeGrades, courseProgress, syncCompletion, spendsAttempt, toUiSubmissionStatus, SUBMISSION_STATUS_LABEL } from '../services/curriculum.js'
import { toAttachmentDto } from '../services/files.js'
import { fullName } from '../services/names.js'
import { listNotifications, notify, toNotificationDto } from '../services/notifications.js'
import { parseLimit } from '../services/pagination.js'
import { submissionInclude, toSubmissionDto } from '../services/submissions.js'

const STUDENT_SELECT = { id: true, firstName: true, lastName: true, middleName: true, email: true, isBlocked: true }
const UI_TO_DB_STATUS = { review: 'submitted', accepted: 'graded', rework: 'needs_revision', replaced: 'replaced' }

const ENROLLMENT_TRANSITIONS = {
  pending: ['active', 'rejected'],
  active: ['expelled'],
  completed: ['expelled'],
  expelled: ['active'],
}

const personDto = (u) => ({ id: u.id, name: fullName(u), email: u.email })

export function createTeacherPeopleRouter({ prisma, ownCourse }) {
  const router = Router()

  // ------------------------------------------------------------------ студенты курса

  router.get('/courses/:id/students', async (req, res) => {
    const course = await ownCourse(req)
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: course.id, status: { in: ['pending', 'active', 'completed', 'expelled'] } },
      include: { student: { select: STUDENT_SELECT } },
      orderBy: { createdAt: 'asc' },
    })
    const members = enrollments.filter((e) => e.status !== 'pending')
    const ids = members.map((e) => e.studentId)

    const structure = await loadStructure(prisma, course.id)
    const lessonsTotal = structure.items.filter((i) => i.type === 'lesson').length
    const [done, lastLesson, lastAttempt, lastSubmission, grades] = await Promise.all([
      prisma.lessonProgress.groupBy({ by: ['studentId'], where: { studentId: { in: ids }, completedAt: { not: null }, lesson: { courseId: course.id } }, _count: { _all: true } }),
      prisma.lessonProgress.groupBy({ by: ['studentId'], where: { studentId: { in: ids }, lesson: { courseId: course.id } }, _max: { completedAt: true } }),
      prisma.testAttempt.groupBy({ by: ['studentId'], where: { studentId: { in: ids }, test: { courseId: course.id } }, _max: { startedAt: true } }),
      prisma.submission.groupBy({ by: ['studentId'], where: { studentId: { in: ids }, homework: { courseId: course.id } }, _max: { submittedAt: true } }),
      loadGrades(prisma, course.id, ids),
    ])
    const doneBy = new Map(done.map((d) => [d.studentId, d._count._all]))
    const latest = (studentId) => {
      const dates = [
        lastLesson.find((x) => x.studentId === studentId)?._max.completedAt,
        lastAttempt.find((x) => x.studentId === studentId)?._max.startedAt,
        lastSubmission.find((x) => x.studentId === studentId)?._max.submittedAt,
      ].filter(Boolean)
      return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null
    }

    const wanted = req.query.status
    const items = members
      .map((e) => {
        const summary = summarizeGrades(grades.get(e.studentId))
        return {
          enrollmentId: e.id,
          studentId: e.studentId,
          ...personDto(e.student),
          status: e.status === 'expelled' ? 'expelled' : 'active',
          completed: e.status === 'completed',
          progress: lessonsTotal ? Math.round(((doneBy.get(e.studentId) ?? 0) / lessonsTotal) * 100) : 0,
          lastActiveAt: latest(e.studentId),
          joinedAt: e.createdAt,
          avg: summary.avg,
          avgStatus: summary.avgStatus,
          gradedCount: summary.gradedCount,
        }
      })
      .filter((m) => !wanted || m.status === wanted)
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))

    const requests = enrollments
      .filter((e) => e.status === 'pending')
      .map((e) => ({
        ...personDto(e.student),
        // id записи должен идти после personDto — иначе student.id перезапишет enrollment.id
        id: e.id,
        enrollmentId: e.id,
        studentId: e.studentId,
        courseId: course.id,
        // дата подачи текущей заявки (при повторной записи createdAt обновляется на сервере)
        createdAt: e.createdAt,
        requestedAt: e.createdAt,
      }))
    res.json({ course: { id: course.id, title: course.title, slug: course.slug }, items, requests })
  })

  // Заявки по всем курсам преподавателя
  router.get('/requests', async (req, res) => {
    const pending = await prisma.enrollment.findMany({
      where: { status: 'pending', course: { teacherId: req.user.id } },
      include: { student: { select: STUDENT_SELECT }, course: { select: { id: true, title: true } } },
      orderBy: { createdAt: 'desc' },
    })
    res.json({
      items: pending.map((e) => ({
        ...personDto(e.student),
        // id записи должен идти после personDto — иначе student.id перезапишет enrollment.id
        id: e.id,
        enrollmentId: e.id,
        studentId: e.studentId,
        courseId: e.course.id,
        courseTitle: e.course.title,
        createdAt: e.createdAt,
        requestedAt: e.createdAt,
      })),
    })
  })

  // Одобрить / отклонить заявку, исключить и вернуть студента
  router.patch('/enrollments/:id', async (req, res) => {
    const id = toId(req.params.id)
    const enrollment = id && (await prisma.enrollment.findFirst({
      where: { id, course: { teacherId: req.user.id } },
      include: { course: { select: { id: true, title: true } } },
    }))
    if (!enrollment) throw notFound('Запись не найдена')
    const status = req.body?.status
    if (!['active', 'rejected', 'expelled'].includes(status)) {
      throw badRequest('Некорректный статус', { status: 'Допустимо: active, rejected, expelled' })
    }
    if (!(ENROLLMENT_TRANSITIONS[enrollment.status] ?? []).includes(status)) {
      throw conflict('Недопустимый переход статуса записи', undefined, 'INVALID_TRANSITION')
    }
    const updated = await prisma.enrollment.update({ where: { id }, data: { status } })
    const text = {
      active: enrollment.status === 'pending' ? 'Заявка на курс одобрена' : 'Вы снова допущены к курсу',
      rejected: 'Заявка на курс отклонена',
      expelled: 'Вы исключены из курса',
    }[status]
    await notify(prisma, enrollment.studentId, { kind: 'enrollment', title: `${text}: «${enrollment.course.title}»`, link: '/my-courses' })
    res.json({ enrollment: { id: updated.id, courseId: updated.courseId, studentId: updated.studentId, status: updated.status } })
  })

  // ------------------------------------------------------------------ страница студента

  router.get('/students/:studentId', async (req, res) => {
    const studentId = toId(req.params.studentId)
    const courseFilter = req.query.course === undefined ? null : toId(req.query.course)
    if (req.query.course !== undefined && !courseFilter) throw badRequest('Некорректный курс')
    const enrollments = studentId
      ? await prisma.enrollment.findMany({
          where: {
            studentId,
            status: { notIn: ['cancelled', 'rejected'] },
            course: { teacherId: req.user.id, ...(courseFilter ? { id: courseFilter } : {}) },
          },
          include: { course: true, student: { select: STUDENT_SELECT } },
          orderBy: { courseId: 'asc' },
        })
      : []
    if (enrollments.length === 0) throw notFound('Студент не найден среди ваших курсов')

    const courses = []
    for (const e of enrollments) {
      const [structure, state, grades, attempts, submissions, tests] = await Promise.all([
        loadStructure(prisma, e.courseId),
        loadStudentState(prisma, studentId, e.courseId),
        loadGrades(prisma, e.courseId, [studentId]),
        prisma.testAttempt.findMany({
          where: { studentId, test: { courseId: e.courseId } },
          include: { answers: true, violations: { orderBy: { at: 'asc' } } },
          orderBy: [{ testId: 'asc' }, { attemptNumber: 'asc' }],
        }),
        prisma.submission.findMany({
          where: { studentId, homework: { courseId: e.courseId } },
          include: { ...submissionInclude, homework: { select: { id: true, title: true, maxScore: true, deadline: true } } },
          orderBy: [{ homeworkId: 'asc' }, { attempt: 'asc' }],
        }),
        prisma.test.findMany({
          where: { courseId: e.courseId },
          orderBy: { orderIndex: 'asc' },
          include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } },
        }),
      ])
      const gradeMap = grades.get(studentId)
      const summary = summarizeGrades(gradeMap)

      courses.push({
        course: { id: e.course.id, title: e.course.title, slug: e.course.slug },
        enrollment: { id: e.id, status: e.status, joinedAt: e.createdAt },
        progress: courseProgress(structure, state),
        grades: Object.fromEntries([...gradeMap].map(([key, g]) => [key, { score: g.score, max: g.max }])),
        avg: summary.avg,
        avgStatus: summary.avgStatus,
        tests: tests.map((t) => {
          const right = new Map(t.questions.map((q) => [q.id, new Set(q.options.filter((o) => o.isCorrect).map((o) => o.id))]))
          return {
            id: t.id,
            title: t.title,
            maxAttempts: t.maxAttempts,
            attemptsUsed: attempts.filter((a) => a.testId === t.id && spendsAttempt(a)).length,
            passingScore: t.passingScore,
            questions: t.questions.map((q) => ({
              id: q.id, text: q.text, kind: q.questionType, explanation: q.explanation ?? '',
              options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.isCorrect })),
            })),
            attempts: attempts
              .filter((a) => a.testId === t.id)
              .map((a) => {
                const times = a.questionTimes ?? {}
                return {
                  ...toAttemptSummary(a, t),
                  answers: t.questions.map((q) => {
                    const selected = a.answers.filter((x) => x.questionId === q.id).map((x) => x.optionId)
                    const set = right.get(q.id)
                    return {
                      questionId: q.id,
                      selected,
                      correct: selected.length === set.size && selected.every((id) => set.has(id)),
                      timeSec: times[q.id] ?? null,
                    }
                  }),
                  violations: a.violations.map(toViolationDto),
                }
              }),
          }
        }),
        homeworks: structure.items
          .filter((i) => i.type === 'homework')
          .map((h) => ({
            id: h.id,
            title: h.title,
            max: h.max,
            due: h.due,
            submissions: submissions.filter((s) => s.homeworkId === h.id).map((s) => toSubmissionDto(s, { max: h.max })),
          })),
      })
    }
    res.json({ student: personDto(enrollments[0].student), courses })
  })

  // ------------------------------------------------------------------ журнал

  router.get('/gradebook', async (req, res) => {
    const courseId = toId(req.query.course)
    if (!courseId) throw badRequest('Укажите курс', { course: 'Обязательный параметр' })
    const course = await ownCourse(req, courseId)
    const structure = await loadStructure(prisma, course.id)
    const items = structure.items
      .filter((i) => i.type !== 'lesson')
      .map((i) => ({
        key: i.key, type: i.type, id: i.id, title: i.title, moduleTitle: i.moduleTitle,
        max: i.type === 'homework' ? i.max : i.questionsCount,
      }))
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: course.id, status: { in: ['active', 'completed'] } },
      include: { student: { select: STUDENT_SELECT } },
    })
    const studentIds = enrollments.map((e) => e.studentId)
    const grades = await loadGrades(prisma, course.id, studentIds)

    // статистика по тестам: только действительные завершённые попытки; недействительные — отдельным счётчиком
    const finished = await prisma.testAttempt.findMany({
      where: { test: { courseId: course.id }, studentId: { in: studentIds }, status: { not: 'in_progress' } },
      select: { testId: true, studentId: true, score: true, passed: true, invalid: true },
    })
    const testStats = {}
    const bestPassed = new Map() // studentId -> { 'test:<id>': passed лучшей действительной попытки }
    for (const item of items.filter((i) => i.type === 'test')) {
      const mine = finished.filter((a) => a.testId === item.id)
      const counted = mine.filter((a) => !a.invalid)
      const bestBy = new Map()
      for (const a of counted) {
        const prev = bestBy.get(a.studentId)
        if (!prev || (a.score ?? 0) > (prev.score ?? 0)) bestBy.set(a.studentId, a)
      }
      for (const [studentId, a] of bestBy) {
        bestPassed.set(studentId, { ...(bestPassed.get(studentId) ?? {}), [item.key]: Boolean(a.passed) })
      }
      const distribution = [0, 0, 0, 0, 0] // 0–20, 21–40, 41–60, 61–80, 81–100 (лучший балл студента)
      for (const a of bestBy.values()) distribution[Math.min(4, Math.max(0, Math.ceil((a.score ?? 0) / 20) - 1))] += 1
      testStats[item.key] = {
        students: bestBy.size,
        passed: [...bestBy.values()].filter((a) => a.passed).length,
        failed: [...bestBy.values()].filter((a) => !a.passed).length,
        attempts: counted.length,
        invalidAttempts: mine.length - counted.length,
        distribution,
      }
    }
    const rows = enrollments
      .map((e) => {
        const g = grades.get(e.studentId)
        const summary = summarizeGrades(g)
        return {
          studentId: e.studentId,
          ...personDto(e.student),
          grades: Object.fromEntries([...g].map(([key, v]) => [key, v.score])),
          // зачтён ли тест: флаг лучшей действительной попытки (ключа нет — попыток нет)
          passed: bestPassed.get(e.studentId) ?? {},
          avg: summary.avg,
          avgStatus: summary.avgStatus,
          gradedCount: summary.gradedCount,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    res.json({ course: { id: course.id, title: course.title, slug: course.slug }, items, rows, testStats })
  })

  // ------------------------------------------------------------------ проверка работ

  const reviewDto = (s, siblings) => {
    const homework = s.homework
    const status = toUiSubmissionStatus(s.status)
    return {
      id: s.id,
      courseId: homework.courseId,
      courseTitle: homework.course.title,
      homeworkId: homework.id,
      homeworkTitle: homework.title,
      studentId: s.studentId,
      studentName: fullName(s.student),
      studentEmail: s.student.email,
      n: s.attempt,
      status,
      statusLabel: SUBMISSION_STATUS_LABEL[status],
      grade: s.grade,
      max: homework.maxScore,
      onTime: homework.deadline ? s.submittedAt <= homework.deadline : true,
      studentNote: s.content ?? '',
      feedback: s.teacherComment ?? '',
      sentAt: s.submittedAt,
      reviewedAt: s.gradedAt,
      files: s.attachments.map(toAttachmentDto),
      previous: siblings
        .filter((x) => x.homeworkId === s.homeworkId && x.studentId === s.studentId && x.attempt < s.attempt)
        .map((x) => ({ n: x.attempt, date: x.submittedAt, status: toUiSubmissionStatus(x.status), grade: x.grade, feedback: x.teacherComment ?? '' })),
    }
  }

  const reviewInclude = {
    ...submissionInclude,
    student: { select: STUDENT_SELECT },
    homework: { include: { course: { select: { id: true, title: true, teacherId: true } } } },
  }

  router.get('/submissions', async (req, res) => {
    const where = { homework: { course: { teacherId: req.user.id } } }
    const { course, status, student } = req.query
    if (course !== undefined) {
      const id = toId(course)
      if (!id) throw badRequest('Некорректный курс')
      where.homework.courseId = id
    }
    if (student !== undefined) {
      const id = toId(student)
      if (!id) throw badRequest('Некорректный студент')
      where.studentId = id
    }
    if (status !== undefined && status !== 'all') {
      if (!UI_TO_DB_STATUS[status]) throw badRequest('Некорректный статус', { status: 'Допустимо: review, accepted, rework, replaced, all' })
      where.status = UI_TO_DB_STATUS[status]
    } else if (status === undefined) {
      where.status = { not: 'replaced' }
    }
    const list = await prisma.submission.findMany({ where, include: reviewInclude, orderBy: { submittedAt: 'desc' }, take: 300 })
    const siblings = list.length
      ? await prisma.submission.findMany({
          where: { homeworkId: { in: [...new Set(list.map((s) => s.homeworkId))] }, studentId: { in: [...new Set(list.map((s) => s.studentId))] } },
          select: { homeworkId: true, studentId: true, attempt: true, submittedAt: true, status: true, grade: true, teacherComment: true },
        })
      : []
    res.json({ items: list.map((s) => reviewDto(s, siblings)) })
  })

  const ownSubmission = async (req) => {
    const id = toId(req.params.id)
    const submission = id && (await prisma.submission.findUnique({ where: { id }, include: reviewInclude }))
    if (!submission || submission.homework.course.teacherId !== req.user.id) throw notFound('Работа не найдена')
    return submission
  }

  router.get('/submissions/:id', async (req, res) => {
    const submission = await ownSubmission(req)
    const siblings = await prisma.submission.findMany({ where: { homeworkId: submission.homeworkId, studentId: submission.studentId } })
    res.json({ submission: reviewDto(submission, siblings) })
  })

  // Оценка и комментарий: { status: 'accepted' | 'rework', grade, feedback }
  router.patch('/submissions/:id', async (req, res) => {
    const submission = await ownSubmission(req)
    const { status, grade, feedback } = req.body ?? {}
    if (!['accepted', 'rework'].includes(status)) throw badRequest('Некорректный статус', { status: 'Допустимо: accepted, rework' })
    if (submission.status === 'replaced') throw conflict('Работа заменена новой попыткой студента', undefined, 'SUBMISSION_REPLACED')
    const newer = await prisma.submission.count({ where: { homeworkId: submission.homeworkId, studentId: submission.studentId, attempt: { gt: submission.attempt } } })
    if (newer > 0) throw conflict('Студент отправил новую попытку — проверьте её', undefined, 'NOT_LATEST')

    const max = submission.homework.maxScore
    let value = null
    if (grade !== undefined && grade !== null && grade !== '') {
      // Только целые неотрицательные: отклоняем «8.0», «-1», «1e2», буквы и прочие символы.
      const parsed =
        typeof grade === 'number'
          ? grade
          : typeof grade === 'string' && /^\d+$/.test(grade.trim())
            ? Number(grade.trim())
            : NaN
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > max) {
        throw badRequest('Некорректная оценка', { grade: `Целое неотрицательное число от 0 до ${max}` })
      }
      value = parsed
    }
    if (status === 'accepted' && value === null) throw badRequest('Выставьте оценку', { grade: 'Обязательное поле' })
    const comment = typeof feedback === 'string' ? feedback.trim() : ''
    if (comment.length > 5000) throw badRequest('Комментарий слишком длинный', { feedback: 'Не более 5000 символов' })
    if (status === 'rework' && !comment) throw badRequest('Опишите, что нужно доработать', { feedback: 'Обязательное поле' })

    const updated = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: status === 'accepted' ? 'graded' : 'needs_revision',
        grade: value,
        teacherComment: comment || null,
        gradedAt: new Date(),
      },
      include: reviewInclude,
    })
    await notify(prisma, submission.studentId, {
      kind: 'grade',
      title:
        status === 'accepted'
          ? `Преподаватель проверил ДЗ «${submission.homework.title}»: ${value} из ${max}`
          : `ДЗ «${submission.homework.title}» возвращено на доработку`,
      body: comment || null,
      link: `/courses/${submission.homework.courseId}/homework/${submission.homeworkId}`,
    })
    if (status === 'accepted') await syncCompletion(prisma, submission.studentId, submission.homework.courseId)
    const siblings = await prisma.submission.findMany({ where: { homeworkId: submission.homeworkId, studentId: submission.studentId } })
    res.json({ submission: reviewDto(updated, siblings) })
  })

  // ------------------------------------------------------------------ нарушения и уведомления

  router.get('/violations', async (req, res) => {
    const where = { attempt: { test: { course: { teacherId: req.user.id } } } }
    if (req.query.course !== undefined) {
      const id = toId(req.query.course)
      if (!id) throw badRequest('Некорректный курс')
      where.attempt.test.courseId = id
    }
    if (req.query.student !== undefined) {
      const id = toId(req.query.student)
      if (!id) throw badRequest('Некорректный студент')
      where.attempt.studentId = id
    }
    if (req.query.test !== undefined) {
      const id = toId(req.query.test)
      if (!id) throw badRequest('Некорректный тест')
      where.attempt.testId = id
    }
    const list = await prisma.testViolation.findMany({
      where,
      orderBy: { at: 'desc' },
      take: 500,
      include: { attempt: { include: { student: { select: STUDENT_SELECT }, test: { include: { course: { select: { id: true, title: true } } } } } } },
    })
    res.json({
      items: list.map((v) => ({
        ...toViolationDto(v),
        attemptNumber: v.attempt.attemptNumber,
        studentId: v.attempt.studentId,
        studentName: fullName(v.attempt.student),
        studentEmail: v.attempt.student.email,
        courseId: v.attempt.test.course.id,
        courseTitle: v.attempt.test.course.title,
        testId: v.attempt.testId,
        testTitle: v.attempt.test.title,
      })),
    })
  })

  // Уведомления преподавателя: заявки, новые работы и нарушения на тестах («Нарушение на тесте: ФИО — тест»)
  router.get('/notifications', async (req, res) => {
    const limit = parseLimit(req.query, { fallback: 50, max: 200 })
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined
    res.json(await listNotifications(prisma, req.user.id, { limit, kind }))
  })

  return router
}
