import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAdminData } from '../context/useAdminData'
import { useAuth } from '../context/useAuth'
import { buildIndex } from '../utils/cabinetSearch'
import { adminSources } from '../utils/cabinetSearchSources'
import CabinetLayout from './CabinetLayout'
import './teacher/teacher.css'
import './admin/admin.css'

/** Кабинет администратора: общий каркас с меню роли «Администратор». */
export default function AdminLayout({ children }) {
  const { user, logout, avatarUrl } = useAuth()
  const { users, categories, courses, pendingTeachers, complaintCourses } = useAdminData()
  const navigate = useNavigate()
  const searchIndex = useMemo(
    () => buildIndex('admin', adminSources({ users, categories, courses })),
    [users, categories, courses],
  )

  const menu = [
    { label: 'Пользователи', to: '/admin/users', count: pendingTeachers },
    { label: 'Категории курсов', to: '/admin/categories' },
    { label: 'Курсы и уроки', to: '/admin/courses', count: complaintCourses },
  ]

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <CabinetLayout
      menu={menu}
      user={{
        name: `${user.firstName} ${user.lastName}`,
        roleLabel: 'Администратор',
        avatarUrl,
      }}
      onLogout={handleLogout}
      search={{ placeholder: 'Поиск по кабинету', index: searchIndex, fallbackTo: '/admin/users' }}
    >
      {children}
    </CabinetLayout>
  )
}
