import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useTeacherData } from '../context/useTeacherData'
import { useTeacherSearchIndex } from '../hooks/useCabinetSearchIndex'
import { formatShortFio } from '../utils/format'
import CabinetLayout from './CabinetLayout'
import './teacher/teacher.css'

const startsWithAny = (pathname, prefixes) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

/** Кабинет преподавателя: общий каркас с меню роли «Преподаватель». */
export default function TeacherLayout({ children }) {
  const { user, logout, avatarUrl } = useAuth()
  const { data, readNotifications, readNotification } = useTeacherData()
  const navigate = useNavigate()
  const searchIndex = useTeacherSearchIndex()

  const reviewCount = data.submissions.filter((item) => item.status === 'review').length

  const menu = [
    {
      label: 'Конструктор курсов',
      to: '/teacher/courses',
      isActive: (p) => startsWithAny(p, ['/teacher/courses']),
    },
    { label: 'Проверка работ', to: '/teacher/review', count: reviewCount },
    {
      label: 'Студенты и заявки',
      to: '/teacher/students',
      count: data.requests.length,
      isActive: (p) => startsWithAny(p, ['/teacher/students']),
    },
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
        name: formatShortFio(user),
        roleLabel: 'Преподаватель',
        avatarUrl,
      }}
      onLogout={handleLogout}
      notifications={{
        items: data.notifications,
        onReadAll: readNotifications,
        onReadOne: readNotification,
      }}
      search={{ placeholder: 'Поиск по кабинету', index: searchIndex }}
    >
      {children}
    </CabinetLayout>
  )
}
