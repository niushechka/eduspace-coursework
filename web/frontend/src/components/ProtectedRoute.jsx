import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { homePathFor } from '../utils/roles'
import TeacherPending from './TeacherPending'

/**
 * Пускает только авторизованных пользователей, остальных отправляет на /login.
 * Если задана `role`, чужую роль перенаправляет на её главный экран.
 * Преподавателя, которого администратор ещё не одобрил, в кабинет не пускает.
 */
export default function ProtectedRoute({ role, children }) {
  const { user, ready } = useAuth()
  const location = useLocation()

  // идёт восстановление сессии — не решаем, гость это или нет
  if (!ready) return <div className="route-loading" role="status" aria-live="polite">Загрузка…</div>

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  if (role && user.role !== role) {
    return <Navigate to={homePathFor(user.role)} replace />
  }
  if (user.role === 'teacher' && user.status === 'pending') {
    return <TeacherPending />
  }
  return children
}
