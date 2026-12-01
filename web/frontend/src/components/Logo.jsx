import { Link } from 'react-router-dom'
import logoForLight from '../assets/logo-transparent-light.png'
import logoForDark from '../assets/logo-transparent-dark.png'
import './Logo.css'

/** Логотип EduSpace с прозрачным фоном. `light` — светлая версия для тёмного фона, `to` — куда ведёт ссылка. */
export default function Logo({ light = false, to = '/' }) {
  return (
    <Link to={to} className="logo" aria-label="EduSpace — на главную">
      <img
        src={light ? logoForDark : logoForLight}
        alt="EduSpace"
        className="logo__img"
        width="160"
        height="40"
      />
    </Link>
  )
}
