import { NavLink, useSearchParams } from 'react-router-dom'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import './AuthLayout.css'

/** Общая обёртка для страниц входа и регистрации: шапка, карточка с вкладками, подвал. */
export default function AuthLayout({ children }) {
  const [searchParams] = useSearchParams()
  // сохраняем ?role=teacher при переключении вкладки «Регистрация»
  const registerTo =
    searchParams.get('role') === 'teacher' ? '/register?role=teacher' : '/register'

  return (
    <>
      <SiteHeader />
      <main className="auth">
        <div className="auth__card">
          <nav className="auth__tabs" aria-label="Вход и регистрация">
            <NavLink to="/login" className="auth__tab">
              Вход
            </NavLink>
            <NavLink to={registerTo} className="auth__tab">
              Регистрация
            </NavLink>
          </nav>

          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
