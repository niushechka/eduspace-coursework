import { useEffect, useRef, useState } from 'react'
import {
  CONTACT_MESSAGE_MAX,
  CONTACT_NAME_LIMIT,
  sanitizeContactName,
  validateContactMessage,
  validateContactName,
  validateEmail,
} from '../utils/validation'
import Button from './Button'
import Field from './Field'
import './ContactDialog.css'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

// Адрес, на который уходят обращения (открывается почтовый клиент пользователя).
const SUPPORT_EMAIL = 'niushechka1@gmail.com'

function validate({ name, email, message }) {
  const errors = {}
  const nameError = validateContactName(name)
  if (nameError) errors.name = nameError
  const emailError = validateEmail(email)
  if (emailError) {
    // ContactDialog: чуть более развёрнутая подсказка формата
    errors.email = emailError === 'Введите корректный адрес почты'
      ? 'Введите корректный email, например name@example.com'
      : emailError
  }
  const messageError = validateContactMessage(message)
  if (messageError) errors.message = messageError
  return errors
}

/** Модальное окно «Связаться с нами». Закрытие — Esc, клик по затемнению, «×» и «Закрыть». */
export default function ContactDialog({ onClose }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)
  const [values, setValues] = useState({ name: '', email: '', message: '' })
  const [errors, setErrors] = useState({})

  const onChange = (key) => (event) => {
    let { value } = event.target
    if (key === 'name') value = sanitizeContactName(value)
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const onSubmit = (event) => {
    event.preventDefault()
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      // Фокус на первое поле с ошибкой — после отрисовки сообщений
      requestAnimationFrame(() => dialogRef.current?.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    const name = values.name.trim()
    const email = values.email.trim()
    const message = values.message.trim()
    window.location.href =
      `mailto:${SUPPORT_EMAIL}?subject=` +
      encodeURIComponent('Обращение с сайта: ' + name) +
      '&body=' +
      encodeURIComponent(message + '\n\nОт: ' + name + ' <' + email + '>')
  }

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

        <form className="contact-dialog__form" onSubmit={onSubmit} noValidate>
          <Field
            label="Ваше имя"
            name="name"
            autoComplete="name"
            required
            maxLength={CONTACT_NAME_LIMIT}
            value={values.name}
            onChange={onChange('name')}
            error={errors.name}
          />
          <Field
            label="Email для ответа"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={values.email}
            onChange={onChange('email')}
            error={errors.email}
          />
          <Field
            label="Сообщение"
            name="message"
            multiline
            rows={5}
            required
            maxLength={CONTACT_MESSAGE_MAX}
            value={values.message}
            onChange={onChange('message')}
            error={errors.message}
          />

          <div className="contact-dialog__actions">
            <Button kind="secondary" onClick={onClose}>
              Закрыть
            </Button>
            <Button type="submit">Отправить</Button>
          </div>
        </form>

        <p className="contact-dialog__alt">
          Или напишите на <a href={`mailto:${SUPPORT_EMAIL}`}>support@eduspace.ru</a>
        </p>
      </div>
    </div>
  )
}
