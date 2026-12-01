import { Link } from 'react-router-dom'
import Logo from './Logo'
import './SiteFooter.css'

const columns = [
  {
    title: 'Платформа',
    links: [
      { label: 'Каталог курсов', to: '/catalog' },
      { label: 'Преподавателям', to: '/register?role=teacher' },
      { label: 'Сертификаты', to: '/certificates' },
    ],
  },
  {
    title: 'Поддержка',
    links: [{ label: 'Связаться с нами', href: 'mailto:support@eduspace.ru' }],
  },
  {
    title: 'Правила',
    links: [{ label: 'Правила проверки работ', href: '/#principles' }],
  },
]

/** `note` — подпись справа внизу (в кабинете — роль пользователя). Логотип всегда ведёт на `/`. */
export default function SiteFooter({ note = 'Все права защищены' }) {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__grid">
          <div>
            <Logo light to="/" />
            <p className="site-footer__about">
              Платформа онлайн-курсов: уроки, тесты, домашние задания и сертификаты в одном месте.
            </p>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <div className="site-footer__title">{col.title}</div>
              <ul className="site-footer__list">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.to ? (
                      <Link to={link.to} className="site-footer__link">
                        {link.label}
                      </Link>
                    ) : (
                      <a href={link.href} className="site-footer__link">
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="site-footer__bottom">
          <span>© 2026 EduSpace</span>
          <span>{note}</span>
        </div>
      </div>
    </footer>
  )
}
