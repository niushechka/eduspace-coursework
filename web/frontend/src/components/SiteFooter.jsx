import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ContactDialog from './ContactDialog'
import Logo from './Logo'
import './SiteFooter.css'

const columns = [
  {
    title: 'Платформа',
    links: [
      { label: 'Каталог курсов', to: '/catalog' },
      { label: 'Преподаватели', to: '/register?role=teacher' },
      { label: 'Сертификаты', to: '/certificates' },
    ],
  },
  {
    title: 'Поддержка',
    links: [{ label: 'Связаться с нами', action: 'contact' }],
  },
  {
    title: 'Правила',
    links: [{ label: 'Правила проверки работ', href: '/#principles' }],
  },
]

/** `note` — подпись справа внизу (в кабинете — роль пользователя). Логотип всегда ведёт на `/`. */
export default function SiteFooter({ note = 'Все права защищены' }) {
  const [contactOpen, setContactOpen] = useState(false)
  const contactTrigger = useRef(null)

  const closeContact = () => {
    setContactOpen(false)
    contactTrigger.current?.focus()
  }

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
                    ) : link.action === 'contact' ? (
                      <button
                        type="button"
                        ref={contactTrigger}
                        className="site-footer__link site-footer__link--button"
                        aria-haspopup="dialog"
                        onClick={() => setContactOpen(true)}
                      >
                        {link.label}
                      </button>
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
      {contactOpen && <ContactDialog onClose={closeContact} />}
    </footer>
  )
}
