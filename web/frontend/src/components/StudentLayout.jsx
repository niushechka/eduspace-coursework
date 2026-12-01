import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useStudentData } from '../context/useStudentData'
import { useStudentSearchIndex } from '../hooks/useCabinetSearchIndex'
import { pendingHomeworkCount } from '../utils/learning'
import CabinetLayout from './CabinetLayout'

const startsWithAny = (pathname, prefixes) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

const inCourse = (pathname, segment) =>
  new RegExp(`^/courses/[^/]+/${segment}(/|$)`).test(pathname)

/** Кабинет студента: общий каркас с меню роли «Студент». */
export default function StudentLayout({ children }) {
  const { user, logout, avatarUrl } = useAuth()
  const { data, readNotifications } = useStudentData()
  const navigate = useNavigate()
  const searchIndex = useStudentSearchIndex()

  const menu = [
    { label: 'Главная', to: '/dashboard' },
    {
      label: 'Каталог курсов',
      to: '/catalog',
      isActive: (p) => startsWithAny(p, ['/catalog', '/my-courses']),
    },
    {
      label: 'Обучение',
      to: '/learning',
      isActive: (p) => p === '/learning' || inCourse(p, 'lessons'),
    },
    {
      label: 'Тесты',
      to: '/tests',
      isActive: (p) => p === '/tests' || inCourse(p, 'tests'),
    },
    {
      label: 'Домашние задания',
      to: '/homework',
      count: pendingHomeworkCount(data),
      isActive: (p) => p === '/homework' || inCourse(p, 'homework'),
    },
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
        roleLabel: 'Студент',
        avatarUrl,
      }}
      onLogout={handleLogout}
      extraUserLinks={[{ label: 'Сертификаты', to: '/profile/certificates' }]}
      notifications={{ items: data.notifications, onReadAll: readNotifications }}
      search={{ placeholder: 'Поиск по кабинету', index: searchIndex }}
    >
      {children}
    </CabinetLayout>
  )
}
