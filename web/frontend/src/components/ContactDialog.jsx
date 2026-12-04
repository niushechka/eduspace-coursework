import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api/http'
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
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Только подпись в футере модалки — без mailto:/href, чтобы не открывать почтовый клиент. */
const SUPPORT_EMAIL_LABEL = 'support@eduspace.ru'

function validate({ name, email, message }) {
  const errors = {}
  const nameError = validateContactName(name)
  if (nameError) errors.name = nameError
  const emailError = validateEmail(email)
  if (emailError) {
    errors.email =
      emailError === 'Введите корректный адрес почты'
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
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')

  const onChange = (key) => (event) => {
    let { value } = event.target
    if (key === 'name') value = sanitizeContactName(value)
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
    setFormError('')
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    event.stopPropagation()
    const found = validate(values)
    setErrors(found)
    setFormError('')
    setSuccess('')
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => dialogRef.current?.querySelector('[aria-invalid="true"]')?.focus())
      return
    }

    // Только HTTP POST — без mailto / location.href / window.open.
    setSubmitting(true)
    try {
      const data = await api.post(
        '/api/contact',
        {
          name: values.name.trim(),
          email: values.email.trim(),
          message: values.message.trim(),
        },
        { auth: false },
      )
      setSuccess(data?.message || 'Сообщение отправлено.')
      setValues({ name: '', email: '', message: '' })
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({
          name: err.fields.name || undefined,
          email: err.fields.email || undefined,
          message: err.fields.message || undefined,
        })
      }
      setFormError(err?.message || 'Не удалось отправить сообщение. Попробуйте позже.')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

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

        {success ? (
          <p className="contact-dialog__success" role="status">
            {success}
          </p>
        ) : null}

        <form className="contact-dialog__form" action="#" method="post" onSubmit={onSubmit} noValidate>
          <Field
            label="Ваше имя"
            name="name"
            autoComplete="name"
            required
            maxLength={CONTACT_NAME_LIMIT}
            value={values.name}
            onChange={onChange('name')}
            error={errors.name}
            disabled={submitting}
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
            disabled={submitting}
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
            disabled={submitting}
          />

          {formError ? (
            <p className="contact-dialog__error" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="contact-dialog__actions">
            <Button kind="secondary" onClick={onClose} disabled={submitting}>
              Закрыть
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Отправка…' : 'Отправить'}
            </Button>
          </div>
        </form>

        <p className="contact-dialog__alt">
          Или напишите на {SUPPORT_EMAIL_LABEL}
        </p>
      </div>
    </div>
  )
}
