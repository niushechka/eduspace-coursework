// Создание уведомлений (в БД, таблица notifications).
export async function notify(prisma, userId, { kind = 'info', title, body = null, link = null }) {
  return prisma.notification.create({ data: { userId, kind, title, body, link } })
}

export const fullName = (u) => [u.lastName, u.firstName, u.middleName].filter(Boolean).join(' ')
export const shortName = (u) => [u.lastName, u.firstName].filter(Boolean).join(' ')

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
