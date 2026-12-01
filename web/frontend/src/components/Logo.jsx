import { Link } from 'react-router-dom'
import logo from '../assets/logo.jpg'
import './Logo.css'

/** Логотип EduSpace. `light` — версия для тёмного фона, `to` — куда ведёт ссылка. */
export default function Logo({ light = false, to = '/' }) {
  return (
    <Link to={to} className="logo" aria-label="EduSpace — на главную">
      <img
        src={logo}
        alt="EduSpace"
        className={light ? 'logo__img logo__img--light' : 'logo__img'}
      />
    </Link>
  )
}
