// Создание уведомлений (в БД, таблица notifications) + push через SSE.
import { realtime } from './realtime.js'

/** Какие области кабинета стоит обновить на клиенте вместе с уведомлением. */
function scopesForKind(kind) {
  switch (kind) {
    case 'grade':
      return ['notifications', 'cabinet', 'homeworks']
    case 'enrollment':
      return ['notifications', 'cabinet', 'courses', 'enrollments']
    case 'homework':
    case 'submission':
      return ['notifications', 'cabinet', 'review']
    default:
      return ['notifications', 'cabinet']
  }
}

export async function notify(prisma, userId, { kind = 'info', title, body = null, link = null }) {
  const n = await prisma.notification.create({ data: { userId, kind, title, body, link } })
  const item = toNotificationDto(n)
  realtime.publish(userId, {
    type: 'notification',
    item,
    scopes: scopesForKind(kind),
  })
  return n
}

/** Уведомить всех активных администраторов (например, о заявке преподавателя). */
export async function notifyAdmins(prisma, { kind = 'info', title, body = null, link = null }) {
  const admins = await prisma.user.findMany({
    where: { role: { code: 'admin' }, isBlocked: false },
    select: { id: true },
  })
  if (admins.length === 0) return { count: 0 }
  const { count } = await prisma.notification.createMany({
    data: admins.map((admin) => ({ userId: admin.id, kind, title, body, link })),
  })
  realtime.publishMany(
    admins.map((a) => a.id),
    { type: 'invalidate', scopes: ['notifications', 'cabinet', 'admin'] },
  )
  return { count }
}

/** Уведомить записанных студентов курса (active/completed) — без причины блокировки. */
export async function notifyCourseStudents(prisma, courseId, { kind = 'info', title, body = null, link = null }) {
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, status: { in: ['active', 'completed'] } },
    select: { studentId: true },
  })
  if (enrollments.length === 0) return { count: 0, studentIds: [] }
  const studentIds = enrollments.map((e) => e.studentId)
  const { count } = await prisma.notification.createMany({
    data: studentIds.map((userId) => ({ userId, kind, title, body, link })),
  })
  realtime.publishMany(studentIds, {
    type: 'invalidate',
    scopes: ['notifications', 'cabinet', 'courses'],
  })
  return { count, studentIds }
}

export const toNotificationDto = (n) => ({
  id: n.id,
  kind: n.kind,
  title: n.title,
  body: n.body,
  text: n.body ? `${n.title}: ${n.body}` : n.title,
  link: n.link,
  read: n.readAt !== null,
  createdAt: n.createdAt,
})

/** Список уведомлений пользователя + число непрочитанных (для кабинетов). */
export async function listNotifications(prisma, userId, { limit = 30, kind } = {}) {
  const where = { userId, ...(kind ? { kind } : {}) }
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ])
  return { items: items.map(toNotificationDto), unread }
}
