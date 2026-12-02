import { NavLink, useNavigate } from 'react-router-dom'
import Button from './Button'
import { useAuth } from '../context/useAuth'
import Logo from './Logo'
import UserMenu from './UserMenu'
import { homePathFor } from '../utils/roles'
import './SiteHeader.css'

/** Шапка публичных страниц: логотип, навигация и вход / меню пользователя. */
const roleLabels = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' }

const navItems = [
  { label: 'Каталог курсов', to: '/catalog' },
  { label: 'Преподаватели', to: '/teachers' },
  { label: 'Сертификаты', to: '/certificates' },
]

/** «Фамилия И.» */
const shortName = (user) =>
  [user.lastName, user.firstName ? `${user.firstName[0]}.` : ''].filter(Boolean).join(' ')

export default function SiteHeader() {
  const { user, logout, avatarUrl } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/', { replace: true })
  }

  const menuLinks = user
    ? [
        { label: 'Перейти в кабинет', to: homePathFor(user.role), primary: true },
        { label: 'Профиль', to: '/profile' },
        ...(user.role === 'student' ? [{ label: 'Сертификаты', to: '/profile/certificates' }] : []),
      ]
    : []

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Logo to="/" />
        <nav className="site-header__nav" aria-label="Основная навигация">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => (isActive ? 'is-active' : undefined)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="site-header__actions">
          {user ? (
            <UserMenu
              variant="light"
              user={{
                name: shortName(user),
                roleLabel: roleLabels[user.role] ?? '',
                avatarUrl,
              }}
              links={menuLinks}
              onLogout={handleLogout}
            />
          ) : (
            <>
              <Button kind="secondary" to="/login">
                Войти
              </Button>
              <Button kind="dark" to="/register">
                Регистрация
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
