import { NavLink, useLocation } from 'react-router-dom'
import { CabinetSearchContext } from '../hooks/useCabinetSearchIndex'
import CabinetSearch from './CabinetSearch'
import Logo from './Logo'
import NotificationsMenu from './NotificationsMenu'
import SiteFooter from './SiteFooter'
import UserMenu from './UserMenu'
import './CabinetLayout.css'

/**
 * Каркас личного кабинета: шапка (логотип, поиск, уведомления, пользователь),
 * навигационная полоса, содержимое и подвал. Не зависит от роли:
 * пункты меню и данные пользователя приходят пропсами.
 *
 * menu: [{ label, to, count?, isActive?(pathname) }]
 * user: { name, roleLabel, avatarUrl? }
 * extraUserLinks: [{ label, to }] — пункты выпадающего меню пользователя после «Профиля»
 * bare: только шапка и навигация; содержимое на всю ширину, без обёртки <main> и подвала
 *   (страница сама отвечает за них, например плеер урока)
 * notifications: { items, onReadAll, onReadOne? } — необязательно
 * search: { placeholder, index } — необязательно; index — из buildIndex() (utils/cabinetSearch),
 *   раздаётся потомкам через CabinetSearchContext (страница /search); по Enter — переход на /search?q=...
 */
export default function CabinetLayout({
  menu,
  user,
  onLogout,
  extraUserLinks,
  notifications,
  search,
  bare = false,
  children,
}) {
  const { pathname } = useLocation()

  return (
    <div className="cabinet">
      <header className="cabinet__header">
        <div className="cabinet__top">
          <div className="cabinet__top-inner">
            <Logo light to="/" />

            {search && (
              <CabinetSearch
                placeholder={search.placeholder}
                index={search.index}
                onAction={(name) => name === 'logout' && onLogout()}
              />
            )}

            <div className="cabinet__right">
              {notifications && (
                <NotificationsMenu
                  items={notifications.items}
                  onReadAll={notifications.onReadAll}
                  onReadOne={notifications.onReadOne}
                />
              )}
              <UserMenu
                user={user}
                links={[{ label: 'Профиль', to: '/profile' }, ...(extraUserLinks ?? [])]}
                onLogout={onLogout}
              />
            </div>
          </div>
        </div>

        <nav className="cabinet__nav" aria-label="Разделы кабинета">
          <div className="cabinet__nav-inner">
            {menu.map((item) => {
              const active = item.isActive ? item.isActive(pathname) : pathname === item.to
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={active ? 'cabinet__link active' : 'cabinet__link'}
                  aria-current={active ? 'page' : undefined}
                >
                  {item.label}
                  {item.count > 0 && (
                    <span className="cabinet__badge">
                      {item.count}
                      <span className="visually-hidden"> требуют внимания</span>
                    </span>
                  )}
                </NavLink>
              )
            })}
          </div>
        </nav>
      </header>

      {bare ? (
        <CabinetSearchContext.Provider value={search?.index ?? null}>
          {children}
        </CabinetSearchContext.Provider>
      ) : (
        <>
          <main className="cabinet__main">
            <CabinetSearchContext.Provider value={search?.index ?? null}>
              {children}
            </CabinetSearchContext.Provider>
          </main>

          <SiteFooter note={user.roleLabel} />
        </>
      )}
    </div>
  )
}
