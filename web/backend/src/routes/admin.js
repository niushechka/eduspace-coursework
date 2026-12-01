// Маршруты администратора: список пользователей, одобрение преподавателей и блокировка.
import { Router } from 'express'
import { badRequest, conflict, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { toPublicUser } from '../services/userMapper.js'

const ROLE_CODES = ['student', 'teacher', 'admin']
const STATUSES = ['active', 'pending', 'blocked']

export function createAdminRouter({ prisma, tokens, authenticate, requireRole }) {
  const router = Router()
  router.use(authenticate, requireRole('admin'))

  // GET /api/admin/users?role=&status=&q=&page=&limit=
  router.get('/users', async (req, res) => {
    const { role, status, q } = req.query
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20))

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
    if (status === 'blocked') await tokens.revokeAllForUser(id)
    res.json({ user: toPublicUser(updated, { avatar: false }) })
  })

  return router
}
