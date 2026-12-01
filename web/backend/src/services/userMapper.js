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

export function toPublicUser(user) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    middleName: user.middleName,
    email: user.email,
    role: user.role.code,
    status: userStatus(user),
    createdAt: user.createdAt,
  }
}
