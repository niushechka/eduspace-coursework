import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useTeacherData } from '../context/useTeacherData'
import { buildIndex } from '../utils/cabinetSearch'
import { teacherSources } from '../utils/cabinetSearchSources'
import CabinetLayout from './CabinetLayout'
import './teacher/teacher.css'

const startsWithAny = (pathname, prefixes) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

/** Кабинет преподавателя: общий каркас с меню роли «Преподаватель». */
export default function TeacherLayout({ children }) {
  const { user, logout, avatarUrl } = useAuth()
  const { data, readNotifications } = useTeacherData()
  const navigate = useNavigate()
  const searchIndex = useMemo(() => buildIndex('teacher', teacherSources(data)), [data])

  const reviewCount = data.submissions.filter((item) => item.status === 'review').length

  const menu = [
    {
      label: 'Конструктор курсов',
      to: '/teacher/courses',
      isActive: (p) => startsWithAny(p, ['/teacher/courses']),
    },
    { label: 'Проверка работ', to: '/teacher/review', count: reviewCount },
    { label: 'Студенты и заявки', to: '/teacher/students', count: data.requests.length },
    { label: 'Журнал и статистика', to: '/teacher/gradebook' },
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
        roleLabel: 'Преподаватель',
        avatarUrl,
      }}
      onLogout={handleLogout}
      notifications={{ items: data.notifications, onReadAll: readNotifications }}
      search={{ placeholder: 'Поиск по кабинету', index: searchIndex, fallbackTo: '/teacher/courses' }}
    >
      {children}
    </CabinetLayout>
  )
}
