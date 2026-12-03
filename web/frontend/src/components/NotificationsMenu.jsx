import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import './NotificationsMenu.css'

/** Кнопка «Уведомления» со счётчиком и выпадающим списком. */
export default function NotificationsMenu({ items, onReadAll, onReadOne }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const panelId = useId()
  const unread = items.filter((item) => !item.read).length

  const handleReadOne = (event, id) => {
    event.preventDefault()
    event.stopPropagation()
    onReadOne?.(id)
  }

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="notifications" ref={rootRef}>
      <button
        type="button"
        className="notifications__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread > 0 ? `Уведомления, непрочитанных: ${unread}` : 'Уведомления'}
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg
          className="notifications__icon"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="notifications__count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="notifications__panel" id={panelId}>
          <div className="notifications__head">
            <span>Уведомления</span>
            {unread > 0 && (
              <button type="button" className="notifications__read" onClick={onReadAll}>
                Прочитать все
              </button>
            )}
          </div>
          <div className="notifications__body">
            {items.length === 0 ? (
              <p className="notifications__empty">Новых уведомлений нет</p>
            ) : (
              <ul className="notifications__list">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={item.read ? 'notifications__item' : 'notifications__item is-unread'}
                  >
                    <span>{item.text}</span>
                    <div className="notifications__meta">
                      <span className="notifications__when">{item.when}</span>
                      {!item.read && onReadOne && (
                        <button
                          type="button"
                          className="notifications__mark"
                          onClick={(event) => handleReadOne(event, item.id)}
                        >
                          Отметить как прочитанное
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="notifications__foot">
            <Link to="/notifications" className="notifications__all" onClick={() => setOpen(false)}>
              Все уведомления
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
