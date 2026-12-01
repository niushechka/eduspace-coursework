import { useEffect, useRef } from 'react'
import Button from './Button'
import './ContactDialog.css'

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

// support@eduspace.ru — адрес из подвала сайта; телефон и адрес — заглушки, заменить на реальные.
const CONTACTS = [
  { label: 'Почта', value: 'support@eduspace.ru', href: 'mailto:support@eduspace.ru' },
  { label: 'Телефон', value: '+375 (17) 000-00-00', href: 'tel:+375170000000' },
  { label: 'Часы работы', value: 'Пн–Пт, 9:00–18:00' },
  { label: 'Адрес', value: 'г. Минск' },
]

/** Модальное окно «Связаться с нами». Закрытие — Esc, клик по затемнению, «×» и «Закрыть». */
export default function ContactDialog({ onClose }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  // Фокус внутрь окна и блокировка прокрутки страницы на время показа
  useEffect(() => {
    dialogRef.current?.querySelector(FOCUSABLE)?.focus()
    const { overflow, paddingRight } = document.body.style
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`
    return () => {
      document.body.style.overflow = overflow
      document.body.style.paddingRight = paddingRight
    }
  }, [])

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      closeRef.current()
      return
    }
    if (event.key !== 'Tab') return
    const nodes = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
    if (nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="contact-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="contact-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-title"
        onKeyDown={onKeyDown}
      >
        <button type="button" className="contact-dialog__x" aria-label="Закрыть" onClick={onClose}>
          ×
        </button>

        <h2 id="contact-title" className="contact-dialog__title">
          Связаться с нами
        </h2>
        <p className="contact-dialog__sub">Ответим на рабочей неделе в течение одного дня.</p>

        <dl className="contact-dialog__rows">
          {CONTACTS.map((item) => (
            <div key={item.label} className="contact-dialog__row">
              <dt>{item.label}</dt>
              <dd>{item.href ? <a href={item.href}>{item.value}</a> : item.value}</dd>
            </div>
          ))}
        </dl>

        <div className="contact-dialog__actions">
          <Button kind="secondary" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>
    </div>
  )
}
