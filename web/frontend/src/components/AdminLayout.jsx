import { useNavigate } from 'react-router-dom'
import { useAdminData } from '../context/useAdminData'
import { useAuth } from '../context/useAuth'
import { useAdminSearchIndex } from '../hooks/useCabinetSearchIndex'
import { formatShortFio } from '../utils/format'
import CabinetLayout from './CabinetLayout'
import './teacher/teacher.css'
import './admin/admin.css'

/** Кабинет администратора: общий каркас с меню роли «Администратор». */
export default function AdminLayout({ children }) {
  const { user, logout, avatarUrl } = useAuth()
  const {
    pendingTeachers,
    complaintCourses,
    pendingUnblockRequests,
    notifications,
    readNotifications,
    readNotification,
  } = useAdminData()
  const navigate = useNavigate()
  const searchIndex = useAdminSearchIndex()
  const coursesBadge = (complaintCourses ?? 0) + (pendingUnblockRequests ?? 0)

  const menu = [
    { label: 'Пользователи', to: '/admin/users', count: pendingTeachers },
    { label: 'Категории курсов', to: '/admin/categories' },
    { label: 'Курсы и уроки', to: '/admin/courses', count: coursesBadge },
  ]

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <CabinetLayout
      menu={menu}
      user={{
        name: formatShortFio(user),
        roleLabel: 'Администратор',
        avatarUrl,
      }}
      onLogout={handleLogout}
      notifications={{
        items: notifications,
        onReadAll: readNotifications,
        onReadOne: readNotification,
      }}
      search={{ placeholder: 'Поиск по кабинету', index: searchIndex }}
    >
      {children}
    </CabinetLayout>
  )
}
