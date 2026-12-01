// Преобразование записи users (+ roles) в публичное представление пользователя.

/**
 * Статус вычисляется из полей БД:
 *  blocked — users.is_blocked = true
 *  pending — преподаватель, которого ещё не одобрил администратор (users.teacher_approved = false)
 *  active  — всё остальное
 */
export function userStatus(user) {
  if (user.isBlocked) return 'blocked'
  if (user.role.code === 'teacher' && !user.teacherApproved) return 'pending'
  return 'active'
}

/**
 * @param {object} user запись users (+ role)
 * @param {{ avatar?: boolean }} [opts] avatar: false — не добавлять avatarUrl (списки, где колонка не загружается)
 */
export function toPublicUser(user, { avatar = true } = {}) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    middleName: user.middleName,
    email: user.email,
    role: user.role.code,
    status: userStatus(user),
    createdAt: user.createdAt,
    ...(avatar ? { avatarUrl: user.avatar ?? null } : {}),
  }
}
