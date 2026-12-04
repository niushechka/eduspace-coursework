// Кабинет преподавателя: свои курсы, программа (модули, уроки, ДЗ, тесты, вопросы), студенты,
// журнал, проверка работ, уведомления. Все маршруты — только одобренному преподавателю и только
// для его собственных курсов (чужой курс = 404).
import express, { Router } from 'express'
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { requireManagedCourse } from '../services/access.js'
import { fillCourseHoursFromLessons } from '../services/courseDuration.js'
import {
  courseInclude,
  COURSE_STATUS_LABEL,
  displayStatus,
  toCourseCounts,
  toCourseDto,
  toUnblockRequestDto,
} from '../services/dto.js'
import {
  byOrder, itemDto, loadEditorTree, parseCourseFields, parseHomeworkFields, parseLessonFields, parseQuestion,
  parseTestFields, publishIssues, optInt, optString,
} from '../services/editor.js'
import {
  deleteStoredLessonVideo,
  MAX_VIDEO_MB,
  minutesFromDurationSeconds,
  parseLessonVideoBuffer,
  saveLessonVideoFile,
  VIDEO_EXTENSIONS,
} from '../services/lessonVideo.js'
import { fullName } from '../services/names.js'
import { notifyAdmins } from '../services/notifications.js'
import { realtime } from '../services/realtime.js'
import { createTeacherPeopleRouter } from './teacherPeople.js'

const KINDS = {
  lesson: { model: 'lesson', plural: 'lessons', parse: parseLessonFields, defaults: { title: 'Новый урок', durationMin: 15, content: '' } },
  homework: {
    model: 'homework', plural: 'homeworks', parse: parseHomeworkFields,
    defaults: { title: 'Новое домашнее задание', description: '', maxScore: 10 },
  },
  test: {
    model: 'test', plural: 'tests', parse: parseTestFields,
    defaults: { title: 'Новый тест', timeLimitMin: 20, maxAttempts: 3, passingScore: 60, showExplanations: true },
  },
}

export function createTeacherRouter({ prisma, config, authenticate, requireRole, requireApproved, uploadLimit }) {
  const router = Router()
  router.use(authenticate, requireRole('teacher'), requireApproved)
  const videoBody = express.raw({
    type: () => true,
    limit: config?.videoBodyLimit ?? '210mb',
  })

  router.get('/ping', (req, res) => {
    res.json({ ok: true, message: 'Кабинет преподавателя доступен', user: req.user })
  })

  const ownCourse = async (req, courseId = toId(req.params.id), args) => {
    if (!courseId) throw notFound('Курс не найден')
    return requireManagedCourse(prisma, req.user, courseId, args)
  }

  /** Курс, к которому относится запись (модуль/урок/ДЗ/тест/вопрос): только свой, иначе 404. */
  async function ownedBy(model, id, include) {
    const entity = id && (await prisma[model].findUnique({ where: { id }, include }))
    return entity
  }

  const courseView = (course, pendingUnblock = null) => ({
    ...toCourseDto(course),
    counts: toCourseCounts(course) ?? { lessons: 0, tests: 0, homework: 0 },
    status: course.status,
    displayStatus: displayStatus(course),
    statusLabel: COURSE_STATUS_LABEL[displayStatus(course)],
    isBlocked: course.isBlocked,
    blockedReason: course.isBlocked
      ? `${course.blockReason ?? ''} Устраните замечания и запросите разблокировку у администратора.`.trim()
      : null,
    unblockRequest: toUnblockRequestDto(pendingUnblock),
    unblockRequestPending: Boolean(pendingUnblock),
  })

  // ------------------------------------------------------------------ курсы

  router.get('/courses', async (req, res) => {
    const courses = await prisma.course.findMany({
      where: { teacherId: req.user.id },
      orderBy: { id: 'asc' },
      include: courseInclude,
    })
    const [pending, unblockPending] = await Promise.all([
      prisma.enrollment.groupBy({
        by: ['courseId'],
        where: { status: 'pending', course: { teacherId: req.user.id } },
        _count: { _all: true },
      }),
      prisma.courseUnblockRequest.findMany({
        where: { teacherId: req.user.id, status: 'pending' },
        select: { id: true, courseId: true, message: true, createdAt: true, status: true },
      }),
    ])
    const pendingBy = new Map(pending.map((p) => [p.courseId, p._count._all]))
    const unblockBy = new Map(unblockPending.map((r) => [r.courseId, r]))
    res.json({
      items: courses.map((c) => ({
        ...courseView(c, unblockBy.get(c.id) ?? null),
        pendingRequests: pendingBy.get(c.id) ?? 0,
      })),
    })
  })

  router.post('/courses', async (req, res) => {
    const data = await parseCourseFields(prisma, req.body ?? {}, { create: true })
    const course = await prisma.course.create({
      // новый курс — черновик, обложка подбирается по числу курсов преподавателя
      data: { ...data, teacherId: req.user.id, status: 'draft', cover: data.cover ?? (await prisma.course.count({ where: { teacherId: req.user.id } })) % 6 },
      include: courseInclude,
    })
    realtime.publishCatalogChanged({ reason: 'course.created', courseId: course.id })
    res.status(201).json({ course: courseView(course), modules: [] })
  })

  const pendingUnblockFor = async (courseId) =>
    prisma.courseUnblockRequest.findFirst({
      where: { courseId, status: 'pending' },
      select: { id: true, message: true, createdAt: true, status: true },
    })

  router.get('/courses/:id', async (req, res) => {
    const base = await ownCourse(req)
    const [course, pendingUnblock, modules] = await Promise.all([
      prisma.course.findUnique({ where: { id: base.id }, include: courseInclude }),
      pendingUnblockFor(base.id),
      loadEditorTree(prisma, base.id),
    ])
    res.json({ course: courseView(course, pendingUnblock), modules })
  })

  // POST /api/teacher/courses/:id/unblock-request  { message? }
  router.post('/courses/:id/unblock-request', async (req, res) => {
    const course = await ownCourse(req)
    if (!course.isBlocked) throw conflict('Курс не заблокирован — заявка не нужна', undefined, 'COURSE_NOT_BLOCKED')
    const existing = await pendingUnblockFor(course.id)
    if (existing) throw conflict('Заявка на разблокировку уже отправлена', undefined, 'UNBLOCK_REQUEST_EXISTS')

    const message = optString(req.body ?? {}, 'message', { max: 1000, label: 'Сообщение' }) ?? ''
    const created = await prisma.courseUnblockRequest.create({
      data: {
        courseId: course.id,
        teacherId: req.user.id,
        message: message || null,
        status: 'pending',
      },
      select: { id: true, message: true, createdAt: true, status: true },
    })

    const teacherLabel = fullName(req.user) || req.user.email
    await notifyAdmins(prisma, {
      kind: 'unblock',
      title: `Заявка на разблокировку курса «${course.title}»`,
      body: message
        ? `${teacherLabel}: ${message}`
        : `${teacherLabel} просит разблокировать курс`,
      link: '/admin/courses',
    })

    res.status(201).json({ unblockRequest: toUnblockRequestDto(created) })
  })

  router.patch('/courses/:id', async (req, res) => {
    const base = await ownCourse(req)
    const body = req.body ?? {}
    const data = await parseCourseFields(prisma, body, { create: false })
    if (body.status !== undefined) {
      if (!['draft', 'published'].includes(body.status)) throw badRequest('Некорректный статус', { status: 'Допустимо: draft, published' })
      if (body.status === 'published' && base.status !== 'published') {
        if (base.isBlocked) throw forbidden('Курс заблокирован администратором — публикация недоступна', 'COURSE_BLOCKED')
        const issues = publishIssues({ ...base, ...data }, await loadEditorTree(prisma, base.id))
        if (issues.length > 0) {
          throw conflict('Курс нельзя опубликовать', { issues: issues.join('; ') }, 'PUBLISH_BLOCKED')
        }
      }
      data.status = body.status
    }
    const course = await prisma.course.update({ where: { id: base.id }, data, include: courseInclude })
    realtime.publishCatalogChanged({ reason: 'course.updated', courseId: course.id })
    res.json({ course: courseView(course, await pendingUnblockFor(course.id)) })
  })

  router.delete('/courses/:id', async (req, res) => {
    const base = await ownCourse(req)
    const enrolled = await prisma.enrollment.count({ where: { courseId: base.id, status: { in: ['pending', 'active', 'completed', 'expelled'] } } })
    if (enrolled > 0) throw conflict('На курсе есть студенты — удалить его нельзя. Переведите курс в черновик', undefined, 'COURSE_HAS_STUDENTS')
    await prisma.course.delete({ where: { id: base.id } })
    realtime.publishCatalogChanged({ reason: 'course.deleted', courseId: base.id })
    res.status(204).end()
  })

  // ------------------------------------------------------------------ модули

  router.post('/courses/:id/modules', async (req, res) => {
    const course = await ownCourse(req)
    const title = optString(req.body ?? {}, 'title', { max: 200, label: 'Название' }) || 'Новый модуль'
    const last = await prisma.courseModule.aggregate({ where: { courseId: course.id }, _max: { orderIndex: true } })
    const module = await prisma.courseModule.create({ data: { courseId: course.id, title, orderIndex: (last._max.orderIndex ?? 0) + 1 } })
    res.status(201).json({ module: { id: module.id, number: (await prisma.courseModule.count({ where: { courseId: course.id } })), title: module.title, items: [] } })
  })

  const ownModule = async (req) => {
    const module = await ownedBy('courseModule', toId(req.params.id), { course: true })
    if (!module || module.course.teacherId !== req.user.id) throw notFound('Модуль не найден')
    return module
  }

  router.patch('/modules/:id', async (req, res) => {
    const module = await ownModule(req)
    const title = optString(req.body ?? {}, 'title', { max: 200, label: 'Название', required: true })
    if (title === undefined) throw badRequest('Укажите название модуля', { title: 'Обязательное поле' })
    const updated = await prisma.courseModule.update({ where: { id: module.id }, data: { title } })
    res.json({ module: { id: updated.id, title: updated.title } })
  })

  router.delete('/modules/:id', async (req, res) => {
    const module = await ownModule(req)
    // уроки, ДЗ и тесты модуля удаляются каскадом, поэтому при наличии работ студентов — отказ
    const [attempts, submissions] = await Promise.all([
      prisma.testAttempt.count({ where: { test: { moduleId: module.id } } }),
      prisma.submission.count({ where: { homework: { moduleId: module.id } } }),
    ])
    if (attempts + submissions > 0) throw conflict('В модуле есть работы студентов — удалить его нельзя', undefined, 'MODULE_HAS_WORK')
    await prisma.courseModule.delete({ where: { id: module.id } })
    res.status(204).end()
  })

  /** Переносит элемент списка с fromIndex на toIndex (мутирует массив). */
  function relocate(list, fromIndex, toIndex) {
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) return false
    const [item] = list.splice(fromIndex, 1)
    list.splice(toIndex, 0, item)
    return true
  }

  /** Цель перемещения: либо { toIndex } (0-based), либо { dir: -1|1 }. */
  function resolveMoveTarget(body, index, length) {
    const toIndex = optInt(body ?? {}, 'toIndex', 0, Math.max(0, length - 1), 'Индекс')
    if (toIndex !== undefined) return toIndex
    const dir = Number(body?.dir)
    if (![-1, 1].includes(dir)) throw badRequest('Укажите toIndex или направление: -1 или 1', { dir: '-1 (вверх) или 1 (вниз)' })
    return index + dir
  }

  router.post('/modules/:id/move', async (req, res) => {
    const module = await ownModule(req)
    const list = await prisma.courseModule.findMany({ where: { courseId: module.courseId }, orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] })
    const index = list.findIndex((m) => m.id === module.id)
    const target = resolveMoveTarget(req.body, index, list.length)
    if (relocate(list, index, target)) {
      await prisma.$transaction(list.map((m, i) => prisma.courseModule.update({ where: { id: m.id }, data: { orderIndex: i + 1 } })))
    }
    res.json({ modules: await loadEditorTree(prisma, module.courseId) })
  })

  // ------------------------------------------------------------------ уроки, ДЗ, тесты

  /** Следующий порядковый номер элемента в модуле (общая нумерация уроков, ДЗ и тестов). */
  async function nextOrder(moduleId) {
    const [a, b, c] = await Promise.all(
      ['lesson', 'homework', 'test'].map((model) => prisma[model].aggregate({ where: { moduleId }, _max: { orderIndex: true } })),
    )
    return Math.max(a._max.orderIndex ?? 0, b._max.orderIndex ?? 0, c._max.orderIndex ?? 0) + 1
  }

  /** Переписывает порядок элементов модуля подряд: 1, 2, 3 … */
  async function renumberModule(moduleId, mutate) {
    const [lessons, homeworks, tests] = await Promise.all([
      prisma.lesson.findMany({ where: { moduleId }, select: { id: true, orderIndex: true } }),
      prisma.homework.findMany({ where: { moduleId }, select: { id: true, orderIndex: true } }),
      prisma.test.findMany({ where: { moduleId }, select: { id: true, orderIndex: true } }),
    ])
    const list = [
      ...lessons.map((x) => ({ ...x, type: 'lesson' })),
      ...homeworks.map((x) => ({ ...x, type: 'homework' })),
      ...tests.map((x) => ({ ...x, type: 'test' })),
    ].sort(byOrder)
    mutate?.(list)
    await prisma.$transaction(list.map((x, i) => prisma[x.type].update({ where: { id: x.id }, data: { orderIndex: i + 1 } })))
  }

  for (const [kind, spec] of Object.entries(KINDS)) {
    const { model, plural } = spec
    const include = kind === 'test' ? { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } } : undefined

    const ownItem = async (req) => {
      const item = await ownedBy(model, toId(req.params.id), { course: true, ...include })
      if (!item || item.course.teacherId !== req.user.id) throw notFound('Элемент не найден')
      return item
    }

    router.post(`/modules/:id/${plural}`, async (req, res) => {
      const module = await ownModule(req)
      const body = req.body ?? {}
      const parsed = spec.parse(body, { create: true })
      const item = await prisma[model].create({
        data: { ...spec.defaults, ...parsed, courseId: module.courseId, moduleId: module.id, orderIndex: await nextOrder(module.id) },
        ...(include ? { include } : {}),
      })
      if (kind === 'lesson') await fillCourseHoursFromLessons(prisma, module.courseId)
      res.status(201).json({ item: itemDto[kind](item) })
    })

    router.get(`/${plural}/:id`, async (req, res) => {
      res.json({ item: itemDto[kind](await ownItem(req)) })
    })

    router.patch(`/${plural}/:id`, async (req, res) => {
      const item = await ownItem(req)
      const data = spec.parse(req.body ?? {}, { create: false, total: item.questions?.length ?? 0 })
      if (kind === 'homework' && data.maxScore !== undefined && data.maxScore < item.maxScore) {
        const above = await prisma.submission.count({ where: { homeworkId: item.id, grade: { gt: data.maxScore } } })
        if (above > 0) throw conflict('Есть оценки выше нового максимума', { max: 'Уменьшить максимальный балл нельзя' }, 'GRADES_ABOVE_MAX')
      }
      if (kind === 'lesson' && data.videoUrl !== undefined) {
        // смена на внешнюю ссылку или очистка — удаляем загруженный файл с диска
        await deleteStoredLessonVideo(config, item)
      }
      const updated = await prisma[model].update({ where: { id: item.id }, data, ...(include ? { include } : {}) })
      if (kind === 'lesson' && data.durationMin !== undefined) await fillCourseHoursFromLessons(prisma, item.courseId)
      res.json({ item: itemDto[kind](updated) })
    })

    router.delete(`/${plural}/:id`, async (req, res) => {
      const item = await ownItem(req)
      if (kind !== 'lesson') {
        const work = kind === 'test'
          ? await prisma.testAttempt.count({ where: { testId: item.id } })
          : await prisma.submission.count({ where: { homeworkId: item.id } })
        if (work > 0) throw conflict('Студенты уже выполняли это задание — удалить его нельзя', undefined, 'ITEM_HAS_WORK')
      }
      if (kind === 'lesson') await deleteStoredLessonVideo(config, item)
      await prisma[model].delete({ where: { id: item.id } })
      if (item.moduleId) await renumberModule(item.moduleId)
      if (kind === 'lesson') await fillCourseHoursFromLessons(prisma, item.courseId)
      res.status(204).end()
    })

    router.post(`/${plural}/:id/move`, async (req, res) => {
      const item = await ownItem(req)
      if (item.moduleId) {
        await renumberModule(item.moduleId, (list) => {
          const index = list.findIndex((x) => x.type === kind && x.id === item.id)
          const target = resolveMoveTarget(req.body, index, list.length)
          relocate(list, index, target)
        })
      }
      res.json({ modules: await loadEditorTree(prisma, item.courseId) })
    })
  }

  // ------------------------------------------------------------------ видео урока

  const ownLesson = async (req) => {
    const lesson = await ownedBy('lesson', toId(req.params.id), { course: true })
    if (!lesson || lesson.course.teacherId !== req.user.id) throw notFound('Урок не найден')
    return lesson
  }

  router.put('/lessons/:id/video', uploadLimit, videoBody, async (req, res) => {
    const lesson = await ownLesson(req)
    const name = typeof req.query.name === 'string' ? req.query.name : req.get('x-file-name') ?? ''
    const parsed = parseLessonVideoBuffer(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), {
      name,
      contentType: req.get('content-type') ?? '',
    })
    if (config?.videoMaxBytes && parsed.size > config.videoMaxBytes) {
      throw new HttpError(413, 'FILE_TOO_LARGE', `Видео больше ${MAX_VIDEO_MB} МБ`, {
        video: `Максимальный размер — ${MAX_VIDEO_MB} МБ`,
      })
    }
    const key = await saveLessonVideoFile(config, lesson.id, parsed)
    const durationMin = minutesFromDurationSeconds(req.query.durationSeconds)
    const updated = await prisma.lesson.update({
      where: { id: lesson.id },
      data: {
        videoUrl: key,
        ...(durationMin !== null ? { durationMin } : {}),
      },
    })
    if (durationMin !== null) await fillCourseHoursFromLessons(prisma, lesson.courseId)
    res.json({
      item: itemDto.lesson(updated),
      limits: { maxMb: MAX_VIDEO_MB, extensions: VIDEO_EXTENSIONS },
    })
  })

  router.delete('/lessons/:id/video', async (req, res) => {
    const lesson = await ownLesson(req)
    await deleteStoredLessonVideo(config, lesson)
    // длительность не сбрасываем — преподаватель может править её вручную
    const updated = await prisma.lesson.update({
      where: { id: lesson.id },
      data: { videoUrl: null },
    })
    res.json({ item: itemDto.lesson(updated) })
  })

  // ------------------------------------------------------------------ вопросы теста

  const questionInclude = { options: { orderBy: { orderIndex: 'asc' } } }
  const ownTest = async (req) => {
    const test = await ownedBy('test', toId(req.params.id), { course: true })
    if (!test || test.course.teacherId !== req.user.id) throw notFound('Тест не найден')
    return test
  }
  const ownQuestion = async (req) => {
    const question = await ownedBy('question', toId(req.params.id), { test: { include: { course: true } }, ...questionInclude })
    if (!question || question.test.course.teacherId !== req.user.id) throw notFound('Вопрос не найден')
    return question
  }
  const questionOut = (q) => ({
    id: q.id, text: q.text, kind: q.questionType, points: q.points, explanation: q.explanation ?? '',
    options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.isCorrect })),
  })
  const hasAttempts = (testId) => prisma.testAttempt.count({ where: { testId } })

  router.post('/tests/:id/questions', async (req, res) => {
    const test = await ownTest(req)
    const { fields, options } = parseQuestion(req.body ?? {})
    const last = await prisma.question.aggregate({ where: { testId: test.id }, _max: { orderIndex: true } })
    const question = await prisma.question.create({
      data: { ...fields, testId: test.id, orderIndex: (last._max.orderIndex ?? 0) + 1, options: { create: options } },
      include: questionInclude,
    })
    res.status(201).json({ question: questionOut(question) })
  })

  router.patch('/questions/:id', async (req, res) => {
    const question = await ownQuestion(req)
    const { fields, options } = parseQuestion(req.body ?? {}, { partial: true })
    if (options && (await hasAttempts(question.testId)) > 0) {
      throw conflict('Студенты уже проходили этот тест — варианты ответов менять нельзя (текст и пояснение можно)', undefined, 'TEST_HAS_ATTEMPTS')
    }
    const updated = await prisma.$transaction(async (tx) => {
      if (options) await tx.answerOption.deleteMany({ where: { questionId: question.id } })
      return tx.question.update({
        where: { id: question.id },
        data: { ...fields, ...(options ? { options: { create: options } } : {}) },
        include: questionInclude,
      })
    })
    res.json({ question: questionOut(updated) })
  })

  router.delete('/questions/:id', async (req, res) => {
    const question = await ownQuestion(req)
    if ((await hasAttempts(question.testId)) > 0) {
      throw conflict('Студенты уже проходили этот тест — удалить вопрос нельзя', undefined, 'TEST_HAS_ATTEMPTS')
    }
    await prisma.question.delete({ where: { id: question.id } })
    const rest = await prisma.question.findMany({ where: { testId: question.testId }, orderBy: { orderIndex: 'asc' }, select: { id: true } })
    await prisma.$transaction(rest.map((q, i) => prisma.question.update({ where: { id: q.id }, data: { orderIndex: i + 1 } })))
    res.status(204).end()
  })

  router.use(createTeacherPeopleRouter({ prisma, ownCourse }))
  return router
}
