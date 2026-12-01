import { useEffect, useId, useRef, useState } from 'react'
import './NotificationsMenu.css'

/** Кнопка «Уведомления» со счётчиком и выпадающим списком. */
export default function NotificationsMenu({ items, onReadAll }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const panelId = useId()
  const unread = items.filter((item) => !item.read).length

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
        onClick={() => setOpen((prev) => !prev)}
      >
        Уведомления
        {unread > 0 && (
          <span className="notifications__count">
            {unread}
            <span className="visually-hidden"> непрочитанных</span>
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
                  <span className="notifications__when">{item.when}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
