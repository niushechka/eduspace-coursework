// Маршруты администратора: пользователи (одобрение преподавателей, блокировка), категории, курсы и уроки.
import { Router } from 'express'
import { badRequest, conflict, notFound } from '../errors.js'
import {
  assertValid,
  normalizeEmail,
  toId,
  validateEmail,
  validateName,
} from '../validation.js'
import { resolveCourseHours } from '../services/courseDuration.js'
import { COURSE_STATUS_LABEL, displayStatus, slugify, teacherName, toUnblockRequestDto } from '../services/dto.js'
import { optInt, optString, parseCourseFields } from '../services/editor.js'
import { fullName } from '../services/names.js'
import { notify, notifyCourseStudents } from '../services/notifications.js'
import { parseLimit, parsePage } from '../services/pagination.js'
import { realtime } from '../services/realtime.js'
import { toPublicUser } from '../services/userMapper.js'

async function resolvePendingUnblockRequests(prisma, courseId, { status, resolvedById, adminNote = null }) {
  return prisma.courseUnblockRequest.updateMany({
    where: { courseId, status: 'pending' },
    data: {
      status,
      adminNote,
      resolvedAt: new Date(),
      resolvedById,
    },
  })
}

const ROLE_CODES = ['student', 'teacher', 'admin']
const STATUSES = ['active', 'pending', 'blocked']

export function createAdminRouter({ prisma, tokens, mailer, authenticate, requireRole }) {
  const router = Router()
  router.use(authenticate, requireRole('admin'))

  // GET /api/admin/users?role=&status=&q=&page=&limit=
  router.get('/users', async (req, res) => {
    const { role, status, q } = req.query
    const page = parsePage(req.query)
    const limit = parseLimit(req.query, { fallback: 20, max: 100 })

    if (role && !ROLE_CODES.includes(role)) throw badRequest('Неизвестная роль', { role: 'Допустимо: student, teacher, admin' })
    if (status && !STATUSES.includes(status)) throw badRequest('Неизвестный статус', { status: 'Допустимо: active, pending, blocked' })

    const where = {}
    if (role) where.role = { code: role }
    if (status === 'blocked') where.isBlocked = true
    if (status === 'pending') Object.assign(where, { isBlocked: false, teacherApproved: false, role: { code: 'teacher' } })
    if (status === 'active') {
      where.isBlocked = false
      where.NOT = { role: { code: 'teacher' }, teacherApproved: false }
    }
    if (typeof q === 'string' && q.trim()) {
      const contains = { contains: q.trim(), mode: 'insensitive' }
      where.OR = [{ email: contains }, { firstName: contains }, { lastName: contains }]
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: { role: true },
        omit: { avatar: true }, // фото в списках не отдаём, чтобы не раздувать ответ
        orderBy: { id: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ])
    res.json({ items: users.map((u) => toPublicUser(u, { avatar: false })), total, page, limit })
  })

  // PATCH /api/admin/users/:id  { firstName?, lastName?, middleName?, email?, role? }
  // Редактирование профиля пользователя. Свою роль менять нельзя; последнего админа — тоже.
  router.patch('/users/:id', async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw badRequest('Некорректный идентификатор пользователя')
    const body = req.body ?? {}

    const target = await prisma.user.findUnique({ where: { id }, include: { role: true }, omit: { avatar: true } })
    if (!target) throw notFound('Пользователь не найден')

    const data = {}
    const errors = {}

    for (const [key, label, required] of [
      ['firstName', 'Имя', true],
      ['lastName', 'Фамилия', true],
      ['middleName', 'Отчество', false],
    ]) {
      if (body[key] === undefined) continue
      errors[key] = validateName(body[key], label, { required })
      data[key] = typeof body[key] === 'string' ? body[key].trim() || null : null
    }

    if (body.email !== undefined) {
      errors.email = validateEmail(body.email)
      data.email = normalizeEmail(body.email)
    }

    let nextRole = null
    if (body.role !== undefined) {
      if (!ROLE_CODES.includes(body.role)) {
        errors.role = 'Допустимо: student, teacher, admin'
      } else {
        nextRole = body.role
      }
    }

    assertValid(errors)

    const roleChanging = nextRole !== null && nextRole !== target.role.code
    if (roleChanging) {
      if (id === req.user.id) {
        throw conflict('Нельзя изменить собственную роль', { role: 'Свою роль менять нельзя' }, 'SELF_ROLE_CHANGE')
      }
      if (target.role.code === 'admin' && nextRole !== 'admin') {
        const admins = await prisma.user.count({
          where: { role: { code: 'admin' }, isBlocked: false },
        })
        if (admins <= 1) {
          throw conflict(
            'Нельзя снять роль с единственного администратора',
            { role: 'Нужен хотя бы один администратор' },
            'LAST_ADMIN',
          )
        }
      }
      data.role = { connect: { code: nextRole } }
      // назначение роли преподавателя админом = сразу одобрен; иначе сбрасываем флаг
      data.teacherApproved = nextRole === 'teacher'
    }

    if (Object.keys(data).length === 0) throw badRequest('Нет данных для обновления')

    if (data.email && data.email !== target.email) {
      const taken = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })
      if (taken) {
        throw conflict('Пользователь с таким email уже зарегистрирован', { email: 'Этот email уже занят' }, 'EMAIL_TAKEN')
      }
    }

    let updated
    try {
      updated = await prisma.user.update({
        where: { id },
        data,
        include: { role: true },
        omit: { avatar: true },
      })
    } catch (err) {
      if (err.code === 'P2002') {
        throw conflict('Пользователь с таким email уже зарегистрирован', { email: 'Этот email уже занят' }, 'EMAIL_TAKEN')
      }
      throw err
    }

    const publicUser = toPublicUser(updated, { avatar: false })
    // Сам пользователь (другие окна) и админы (списки) получают live-обновление
    realtime.publish(id, { type: 'user.updated', user: publicUser })
    void realtime.publishToAdmins(prisma, { type: 'invalidate', scopes: ['admin'] })
    res.json({ user: publicUser })
  })

  // PATCH /api/admin/users/:id/status  { status: 'active' | 'pending' | 'blocked' }
  //   active  — одобрить преподавателя / разблокировать пользователя
  //   blocked — заблокировать (все сессии пользователя отзываются)
  //   pending — вернуть преподавателя в ожидание проверки
  router.patch('/users/:id/status', async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw badRequest('Некорректный идентификатор пользователя')
    const status = req.body?.status
    if (!STATUSES.includes(status)) {
      throw badRequest('Некорректный статус', { status: 'Допустимо: active, pending, blocked' })
    }
    if (id === req.user.id) throw conflict('Нельзя изменить статус собственной учётной записи', undefined, 'SELF_STATUS_CHANGE')

    const target = await prisma.user.findUnique({ where: { id }, include: { role: true }, omit: { avatar: true } })
    if (!target) throw notFound('Пользователь не найден')
    if (status === 'pending' && target.role.code !== 'teacher') {
      throw badRequest('Статус «ожидает проверки» применим только к преподавателям', { status: 'Только для преподавателей' })
    }

    const data =
      status === 'blocked'
        ? { isBlocked: true }
        : status === 'pending'
          ? { isBlocked: false, teacherApproved: false }
          : { isBlocked: false, teacherApproved: true }

    const updated = await prisma.user.update({ where: { id }, data, include: { role: true }, omit: { avatar: true } })
    const publicUser = toPublicUser(updated, { avatar: false })
    if (status === 'blocked') {
      await tokens.revokeAllForUser(id)
      realtime.publish(id, {
        type: 'account.blocked',
        message: 'Ваша учётная запись заблокирована администратором. Обратитесь к администратору.',
      })
      realtime.closeUser(id)
    } else {
      realtime.publish(id, { type: 'user.updated', user: publicUser })
      realtime.publish(id, { type: 'invalidate', scopes: ['cabinet'] })
    }
    void realtime.publishToAdmins(prisma, { type: 'invalidate', scopes: ['admin'] })
    res.json({ user: publicUser })
  })

  // POST /api/admin/users/:id/reject-teacher
  // Отклонить заявку: письмо заявителю + удаление pending-аккаунта (учётка не создаётся / не активируется).
  // Не путать с блокировкой: заблокированный пользователь остаётся в БД.
  router.post('/users/:id/reject-teacher', async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw badRequest('Некорректный идентификатор пользователя')
    if (id === req.user.id) throw conflict('Нельзя отклонить собственную заявку', undefined, 'SELF_STATUS_CHANGE')

    const target = await prisma.user.findUnique({
      where: { id },
      include: { role: true, _count: { select: { taughtCourses: true } } },
      omit: { avatar: true },
    })
    if (!target) throw notFound('Пользователь не найден')
    if (target.role.code !== 'teacher' || target.teacherApproved) {
      throw badRequest('Отклонить можно только заявку преподавателя, ожидающую проверки', {
        status: 'Только pending-преподаватель',
      })
    }
    if (target._count.taughtCourses > 0) {
      throw conflict('У пользователя есть курсы — отклонить заявку удалением нельзя', undefined, 'TEACHER_HAS_COURSES')
    }

    const snapshot = {
      id: target.id,
      email: target.email,
      firstName: target.firstName,
      lastName: target.lastName,
      middleName: target.middleName,
    }

    await tokens.revokeAllForUser(id)
    await prisma.user.delete({ where: { id } })
    // Письмо после удаления: сбой SMTP не откатывает отклонение; без SMTP — лог в mailer.
    let mailSent = false
    try {
      const mail = await mailer.sendTeacherApplicationRejected(snapshot)
      mailSent = Boolean(mail?.sent)
    } catch (err) {
      console.error(`[mail] не удалось уведомить об отклонении заявки ${snapshot.email}:`, err?.message || err)
    }

    res.json({ ok: true, rejectedUserId: snapshot.id, email: snapshot.email, mailSent })
  })

  // ------------------------------------------------------------------ категории

  const categoryDto = (c) => ({
    id: c.id,
    name: c.name,
    slug: slugify(c.name),
    description: c.description ?? '',
    coursesCount: c._count.courses,
  })

  const categoryFields = (body, { create }) => {
    const name = optString(body, 'name', { max: 100, label: 'Название', required: create })
    if (name !== undefined && name.length < 2) throw badRequest('Проверьте правильность заполнения полей', { name: 'Название — не короче 2 символов' })
    const description = optString(body, 'description', { max: 1000, label: 'Описание' })
    return { ...(name !== undefined ? { name } : {}), ...(description !== undefined ? { description: description || null } : {}) }
  }

  const duplicate = (err) => {
    if (err.code === 'P2002') throw conflict('Категория с таким названием уже существует', { name: 'Название должно быть уникальным' }, 'CATEGORY_EXISTS')
    throw err
  }

  router.get('/categories', async (_req, res) => {
    const items = await prisma.category.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { courses: true } } } })
    res.json({ items: items.map(categoryDto) })
  })

  router.post('/categories', async (req, res) => {
    const data = categoryFields(req.body ?? {}, { create: true })
    const category = await prisma.category.create({ data, include: { _count: { select: { courses: true } } } }).catch(duplicate)
    realtime.publishCatalogChanged({ reason: 'category.created', categoryId: category.id })
    res.status(201).json({ category: categoryDto(category) })
  })

  router.patch('/categories/:id', async (req, res) => {
    const id = toId(req.params.id)
    if (!id || !(await prisma.category.findUnique({ where: { id } }))) throw notFound('Категория не найдена')
    const category = await prisma.category
      .update({ where: { id }, data: categoryFields(req.body ?? {}, { create: false }), include: { _count: { select: { courses: true } } } })
      .catch(duplicate)
    realtime.publishCatalogChanged({ reason: 'category.updated', categoryId: category.id })
    res.json({ category: categoryDto(category) })
  })

  router.delete('/categories/:id', async (req, res) => {
    const id = toId(req.params.id)
    const category = id && (await prisma.category.findUnique({ where: { id }, include: { _count: { select: { courses: true } } } }))
    if (!category) throw notFound('Категория не найдена')
    if (category._count.courses > 0) {
      throw conflict('В категории есть курсы — удалить её нельзя', undefined, 'CATEGORY_NOT_EMPTY')
    }
    await prisma.category.delete({ where: { id } })
    realtime.publishCatalogChanged({ reason: 'category.deleted', categoryId: id })
    res.status(204).end()
  })

  // ------------------------------------------------------------------ курсы и уроки

  const adminCourseInclude = {
    category: true,
    teacher: true,
    _count: { select: { enrollments: { where: { status: { in: ['active', 'completed'] } } } } },
    modules: {
      orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
      include: {
        lessons: {
          orderBy: { orderIndex: 'asc' },
          select: { id: true, title: true, durationMin: true, isBlocked: true, blockReason: true },
        },
        _count: { select: { tests: true, homeworks: true } },
      },
    },
    lessons: {
      where: { moduleId: null },
      orderBy: { orderIndex: 'asc' },
      select: { id: true, title: true, durationMin: true, isBlocked: true, blockReason: true },
    },
    unblockRequests: {
      where: { status: 'pending' },
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: { id: true, message: true, status: true, createdAt: true, teacherId: true },
    },
  }

  const lessonDto = (l) => ({ id: l.id, title: l.title, isBlocked: l.isBlocked, reason: l.blockReason ?? '' })

  const adminCourseDto = (c) => {
    const status = displayStatus(c)
    const modules = c.modules.map((m) => ({
      id: m.id,
      title: m.title,
      lessons: m.lessons.map(lessonDto),
      tests: m._count.tests,
      homework: m._count.homeworks,
    }))
    if (c.lessons.length > 0) modules.push({ id: null, title: 'Материалы курса', lessons: c.lessons.map(lessonDto), tests: 0, homework: 0 })
    const pendingUnblock = Array.isArray(c.unblockRequests) ? c.unblockRequests[0] ?? null : null
    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      categoryId: c.categoryId,
      category: { id: c.category.id, name: c.category.name },
      teacherId: c.teacherId,
      teacher: { id: c.teacher.id, name: teacherName(c.teacher), fullName: fullName(c.teacher) },
      students: c._count.enrollments,
      cover: c.cover,
      level: c.level,
      hours: resolveCourseHours(
        c.durationHours,
        [...c.modules.flatMap((m) => m.lessons), ...c.lessons].reduce((sum, l) => sum + (l.durationMin ?? 0), 0),
      ),
      status,
      statusLabel: COURSE_STATUS_LABEL[status],
      isBlocked: c.isBlocked,
      reason: c.blockReason ?? '',
      complaints: c.complaintsCount,
      complaintNote: c.complaintNote ?? '',
      unblockRequest: toUnblockRequestDto(pendingUnblock, { includeTeacherId: true }),
      unblockRequestPending: Boolean(pendingUnblock),
      modules: modules.filter((m) => m.lessons.length > 0 || m.tests > 0 || m.homework > 0),
    }
  }

  const loadAdminCourse = async (id) => {
    const course = id && (await prisma.course.findUnique({ where: { id }, include: adminCourseInclude }))
    if (!course) throw notFound('Курс не найден')
    return course
  }

  // GET /api/admin/courses?q=&category=<id>&status=published|draft|blocked|complaints|unblock
  router.get('/courses', async (req, res) => {
    const { q, category, status } = req.query
    const where = {}
    if (category !== undefined) {
      const id = toId(category)
      if (!id) throw badRequest('Некорректная категория')
      where.categoryId = id
    }
    if (status !== undefined) {
      if (!['published', 'draft', 'blocked', 'complaints', 'unblock'].includes(status)) {
        throw badRequest('Некорректный статус', { status: 'Допустимо: published, draft, blocked, complaints, unblock' })
      }
      if (status === 'blocked') where.isBlocked = true
      else if (status === 'complaints') Object.assign(where, { complaintsCount: { gt: 0 }, isBlocked: false })
      else if (status === 'unblock') Object.assign(where, { isBlocked: true, unblockRequests: { some: { status: 'pending' } } })
      else Object.assign(where, { status, isBlocked: false })
    }
    if (typeof q === 'string' && q.trim()) {
      const contains = { contains: q.trim(), mode: 'insensitive' }
      where.OR = [{ title: contains }, { teacher: { OR: [{ firstName: contains }, { lastName: contains }] } }]
    }
    const [courses, complaintCourses, pendingUnblockRequests] = await Promise.all([
      prisma.course.findMany({ where, orderBy: { id: 'asc' }, include: adminCourseInclude }),
      prisma.course.count({ where: { complaintsCount: { gt: 0 }, isBlocked: false } }),
      prisma.courseUnblockRequest.count({ where: { status: 'pending' } }),
    ])
    res.json({
      items: courses.map(adminCourseDto),
      complaintCourses,
      pendingUnblockRequests,
    })
  })

  router.get('/courses/:id', async (req, res) => {
    res.json({ course: adminCourseDto(await loadAdminCourse(toId(req.params.id))) })
  })

  router.post('/courses', async (req, res) => {
    const body = req.body ?? {}
    const teacherId = toId(body.teacherId)
    const teacher = teacherId && (await prisma.user.findFirst({ where: { id: teacherId, role: { code: 'teacher' } }, select: { id: true } }))
    if (!teacher) throw badRequest('Выберите преподавателя', { teacherId: 'Преподаватель не найден' })
    const data = await parseCourseFields(prisma, body, { create: true })
    const course = await prisma.course.create({ data: { ...data, teacherId, status: body.status === 'published' ? 'published' : 'draft' }, select: { id: true } })
    realtime.publishCatalogChanged({ reason: 'course.created', courseId: course.id })
    res.status(201).json({ course: adminCourseDto(await loadAdminCourse(course.id)) })
  })

  // Решение по заявке: { action: 'approve' | 'reject', note? }
  // approve — разблокирует курс; reject — оставляет блок, уведомляет преподавателя
  router.post('/courses/:id/unblock-request', async (req, res) => {
    const course = await loadAdminCourse(toId(req.params.id))
    const pending = course.unblockRequests?.[0]
    if (!pending) throw notFound('Открытая заявка на разблокировку не найдена')

    const body = req.body ?? {}
    const action = body.action
    if (!['approve', 'reject'].includes(action)) {
      throw badRequest('Укажите действие', { action: 'Допустимо: approve, reject' })
    }
    const note = optString(body, 'note', { max: 1000, label: 'Комментарий' }) ?? ''

    if (action === 'approve') {
      await prisma.course.update({
        where: { id: course.id },
        data: { isBlocked: false, blockReason: null },
      })
      await resolvePendingUnblockRequests(prisma, course.id, {
        status: 'approved',
        resolvedById: req.user.id,
        adminNote: note || null,
      })
      await notify(prisma, course.teacherId, {
        kind: 'info',
        title: `Курс «${course.title}» разблокирован`,
        body: note || 'Заявка на разблокировку одобрена',
        link: `/teacher/courses/${course.id}`,
      })
      const students = await notifyCourseStudents(prisma, course.id, {
        kind: 'info',
        title: `Курс «${course.title}» разблокирован`,
        link: '/my-courses',
      })
      realtime.publish(course.teacherId, {
        type: 'course.changed',
        courseId: course.id,
        isBlocked: false,
        title: course.title,
        message: `Курс «${course.title}» разблокирован.`,
      })
      realtime.publishMany(students.studentIds ?? [], {
        type: 'course.changed',
        courseId: course.id,
        isBlocked: false,
        title: course.title,
        message: `Курс «${course.title}» снова доступен.`,
      })
    } else {
      if (!course.isBlocked) throw conflict('Курс уже разблокирован', undefined, 'COURSE_NOT_BLOCKED')
      await resolvePendingUnblockRequests(prisma, course.id, {
        status: 'rejected',
        resolvedById: req.user.id,
        adminNote: note || null,
      })
      await notify(prisma, course.teacherId, {
        kind: 'info',
        title: `Заявка на разблокировку курса «${course.title}» отклонена`,
        body: note || null,
        link: `/teacher/courses/${course.id}`,
      })
    }

    void realtime.publishToAdmins(prisma, { type: 'invalidate', scopes: ['admin'] })
    realtime.publishCatalogChanged({ reason: 'course.unblock', courseId: course.id })
    res.json({ course: adminCourseDto(await loadAdminCourse(course.id)) })
  })

  // Редактирование полей, блокировка (isBlocked + reason), жалобы (complaints, complaintNote)
  router.patch('/courses/:id', async (req, res) => {
    const existing = await loadAdminCourse(toId(req.params.id))
    const body = req.body ?? {}
    const data = await parseCourseFields(prisma, body, { create: false })
    if (body.status !== undefined) {
      if (!['draft', 'published'].includes(body.status)) throw badRequest('Некорректный статус', { status: 'Допустимо: draft, published' })
      data.status = body.status
    }
    if (body.teacherId !== undefined) {
      const teacher = await prisma.user.findFirst({ where: { id: toId(body.teacherId) ?? -1, role: { code: 'teacher' } }, select: { id: true } })
      if (!teacher) throw badRequest('Преподаватель не найден', { teacherId: 'Не найден' })
      data.teacherId = teacher.id
    }
    const note = optString(body, 'complaintNote', { max: 1000, label: 'Заметка о жалобах' })
    if (note !== undefined) data.complaintNote = note || null
    const complaints = optInt(body, 'complaints', 0, 100_000, 'Жалобы')
    if (complaints !== undefined) data.complaintsCount = complaints

    if (body.isBlocked !== undefined) {
      if (typeof body.isBlocked !== 'boolean') throw badRequest('Некорректное значение', { isBlocked: 'true или false' })
      const reason = optString(body, 'reason', { max: 1000, label: 'Причина' }) ?? ''
      if (body.isBlocked && reason.length < 5) {
        throw badRequest('Укажите причину блокировки', { reason: 'Укажите причину — не короче 5 символов' })
      }
      data.isBlocked = body.isBlocked
      data.blockReason = body.isBlocked ? reason : null
    }
    await prisma.course.update({ where: { id: existing.id }, data })
    if (body.isBlocked !== undefined && body.isBlocked !== existing.isBlocked) {
      if (!body.isBlocked) {
        await resolvePendingUnblockRequests(prisma, existing.id, {
          status: 'approved',
          resolvedById: req.user.id,
        })
      }
      await notify(prisma, existing.teacherId, {
        kind: 'info',
        title: body.isBlocked ? `Курс «${existing.title}» заблокирован администратором` : `Курс «${existing.title}» разблокирован`,
        body: body.isBlocked ? data.blockReason : null,
        link: `/teacher/courses/${existing.id}`,
      })
      // Студентам — без причины блокировки, только факт блокировки/разблокировки.
      const students = await notifyCourseStudents(prisma, existing.id, {
        kind: 'info',
        title: body.isBlocked ? `Курс «${existing.title}» заблокирован` : `Курс «${existing.title}» разблокирован`,
        link: '/my-courses',
      })
      const courseEvent = {
        type: 'course.changed',
        courseId: existing.id,
        isBlocked: Boolean(body.isBlocked),
        title: existing.title,
        message: body.isBlocked
          ? `Курс «${existing.title}» заблокирован администратором. Доступ к обучению временно закрыт.`
          : `Курс «${existing.title}» снова доступен.`,
      }
      realtime.publish(existing.teacherId, courseEvent)
      realtime.publishMany(students.studentIds ?? [], courseEvent)
    }
    void realtime.publishToAdmins(prisma, { type: 'invalidate', scopes: ['admin'] })
    realtime.publishCatalogChanged({ reason: 'course.updated', courseId: existing.id })
    res.json({ course: adminCourseDto(await loadAdminCourse(existing.id)) })
  })

  router.delete('/courses/:id', async (req, res) => {
    const course = await loadAdminCourse(toId(req.params.id))
    const enrolled = await prisma.enrollment.count({ where: { courseId: course.id, status: { in: ['pending', 'active', 'completed', 'expelled'] } } })
    if (enrolled > 0) throw conflict('На курсе есть студенты — заблокируйте курс вместо удаления', undefined, 'COURSE_HAS_STUDENTS')
    await prisma.course.delete({ where: { id: course.id } })
    realtime.publishCatalogChanged({ reason: 'course.deleted', courseId: course.id })
    res.status(204).end()
  })

  // Блокировка урока: { isBlocked, reason }
  router.patch('/lessons/:id', async (req, res) => {
    const id = toId(req.params.id)
    const lesson = id && (await prisma.lesson.findUnique({ where: { id }, select: { id: true, courseId: true } }))
    if (!lesson) throw notFound('Урок не найден')
    const body = req.body ?? {}
    if (typeof body.isBlocked !== 'boolean') throw badRequest('Укажите isBlocked', { isBlocked: 'true или false' })
    const reason = optString(body, 'reason', { max: 1000, label: 'Причина' }) ?? ''
    if (body.isBlocked && reason.length < 5) {
      throw badRequest('Укажите причину блокировки', { reason: 'Укажите причину — не короче 5 символов' })
    }
    const updated = await prisma.lesson.update({
      where: { id },
      data: { isBlocked: body.isBlocked, blockReason: body.isBlocked ? reason : null },
      select: { id: true, title: true, isBlocked: true, blockReason: true, courseId: true },
    })
    res.json({ lesson: { ...lessonDto(updated), courseId: updated.courseId } })
  })

  return router
}
