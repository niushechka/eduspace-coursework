// Чистые функции кабинета администратора.

export const roleMeta = {
  student: { label: 'Студент', tone: 'neutral' },
  teacher: { label: 'Преподаватель', tone: 'flame' },
  admin: { label: 'Администратор', tone: 'dark' },
}

export const roleOptions = ['student', 'teacher', 'admin']

/** «2026-11-28» или ISO → «28.11.2026». */
export function formatDate(iso) {
  if (!iso) return '—'
  const datePart = String(iso).slice(0, 10)
  const [year, month, day] = datePart.split('-')
  return year && month && day ? `${day}.${month}.${year}` : '—'
}

/** Статус пользователя для отображения и фильтра: blocked | pending | active. */
export function userStatus(user) {
  if (user.isBlocked) return 'blocked'
  if (user.role === 'teacher' && user.approval === 'pending') return 'pending'
  return 'active'
}

export const statusMeta = {
  active: { label: 'Активен', tone: 'blue' },
  pending: { label: 'Ждёт одобрения', tone: 'flame' },
  blocked: { label: 'Заблокирован', tone: 'truffle' },
}

/** Статус курса для отображения: блокировка важнее черновика/публикации. */
export function courseStatus(course) {
  return course.isBlocked ? 'blocked' : course.status
}
