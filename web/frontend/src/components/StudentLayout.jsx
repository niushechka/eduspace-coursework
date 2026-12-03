import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useStudentData } from '../context/useStudentData'
import { useStudentSearchIndex } from '../hooks/useCabinetSearchIndex'
import { formatShortFio } from '../utils/format'
import CabinetLayout from './CabinetLayout'

const inCourse = (pathname, segment) =>
  new RegExp(`^/courses/[^/]+/${segment}(/|$)`).test(pathname)

const isTestTake = (pathname) => /^\/courses\/[^/]+\/tests\/[^/]+\/take\/?$/.test(pathname)
const isHwSubmit = (pathname) => /^\/courses\/[^/]+\/homework\/[^/]+\/submit\/?$/.test(pathname)

/** Кабинет студента: общий каркас с меню роли «Студент». */
export default function StudentLayout({ bare = false, children }) {
  const { user, logout, avatarUrl } = useAuth()
  const { data, readNotifications, readNotification } = useStudentData()
  const navigate = useNavigate()
  const searchIndex = useStudentSearchIndex()

  const menu = [
    { label: 'Главная', to: '/dashboard' },
    {
      label: 'Обучение',
      to: '/learning',
      // превью теста/ДЗ в программе курса — тоже «Обучение»; /take и /submit — разделы Тесты/ДЗ
      isActive: (p) =>
        p === '/learning' ||
        inCourse(p, 'lessons') ||
        (inCourse(p, 'tests') && !isTestTake(p)) ||
        (inCourse(p, 'homework') && !isHwSubmit(p)),
    },
    {
      label: 'Тесты',
      to: '/tests',
      isActive: (p) => p === '/tests' || isTestTake(p),
    },
    {
      label: 'Домашние задания',
      to: '/homework',
      count: data.dashboard?.stats?.pendingHomework ?? 0,
      isActive: (p) => p === '/homework' || isHwSubmit(p),
    },
  ]

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <CabinetLayout
      menu={menu}
      bare={bare}
      user={{
        name: formatShortFio(user),
        roleLabel: 'Студент',
        avatarUrl,
      }}
      onLogout={handleLogout}
      extraUserLinks={[{ label: 'Сертификаты', to: '/profile/certificates' }]}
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
