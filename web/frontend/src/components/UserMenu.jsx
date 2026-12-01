import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from './Avatar'
import './UserMenu.css'

/**
 * Пользователь в шапке: аватар, имя и роль — кнопка, открывающая список
 * ссылок (links: [{ label, to, primary? }]) и пункт «Выйти» отдельным блоком.
 * primary — выделенный пункт с акцентным маркером.
 * variant: 'dark' (тёмная шапка кабинета, по умолчанию) | 'light' (светлая публичная шапка).
 */
export default function UserMenu({ user, links, onLogout, variant = 'dark' }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const close = () => setOpen(false)

  return (
    <div className={variant === 'light' ? 'user-menu user-menu--light' : 'user-menu'} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="user-menu__trigger"
        aria-label={`Меню пользователя: ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Avatar name={user.name} size={36} src={user.avatarUrl} />
        <span className="user-menu__text">
          <span className="user-menu__name">{user.name}</span>
          <span className="user-menu__role">{user.roleLabel}</span>
        </span>
        <span className="user-menu__caret" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" focusable="false">
            <path
              d="M3.5 6 8 10.5 12.5 6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open && (
        <div className="user-menu__list" id={menuId} role="menu" aria-label="Меню пользователя">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              role="menuitem"
              className={link.primary ? 'user-menu__item user-menu__item--primary' : 'user-menu__item'}
              onClick={close}
            >
              {link.label}
              {link.primary && (
                <span className="user-menu__arrow" aria-hidden="true">
                  →
                </span>
              )}
            </Link>
          ))}
          <div className="user-menu__sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="user-menu__item"
            onClick={() => {
              close()
              onLogout()
            }}
          >
            Выйти
          </button>
        </div>
      )}
    </div>
  )
}
