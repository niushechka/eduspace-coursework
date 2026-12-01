/** Главный экран кабинета по роли пользователя. */
export function homePathFor(role) {
  if (role === 'admin') return '/admin/users'
  return role === 'teacher' ? '/teacher/courses' : '/dashboard'
}
