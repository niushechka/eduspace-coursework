// Создание уведомлений (в БД, таблица notifications).
export async function notify(prisma, userId, { kind = 'info', title, body = null, link = null }) {
  return prisma.notification.create({ data: { userId, kind, title, body, link } })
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
