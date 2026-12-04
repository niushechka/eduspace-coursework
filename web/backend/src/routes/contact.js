// Публичная форма «Связаться с нами»: POST /api/contact → письмо на CONTACT_EMAIL.
import { Router } from 'express'
import { HttpError } from '../errors.js'
import { assertValid, normalizeEmail, validateEmail } from '../validation.js'

const CONTACT_NAME_LIMIT = 100
const CONTACT_MESSAGE_MIN = 10
const CONTACT_MESSAGE_MAX = 2000
const CONTACT_NAME_RE = /^[\p{L}\p{M}]+(?:[\s-][\p{L}\p{M}]+)*$/u

function validateContactName(value) {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!v) return 'Введите имя'
  if (v.length > CONTACT_NAME_LIMIT) return `Не больше ${CONTACT_NAME_LIMIT} символов`
  if (!CONTACT_NAME_RE.test(v)) return 'Имя может содержать только буквы, пробелы и дефис'
  return null
}

function validateContactMessage(value) {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!v) return 'Введите сообщение'
  if (v.length < CONTACT_MESSAGE_MIN) {
    return `Сообщение слишком короткое: минимум ${CONTACT_MESSAGE_MIN} символов`
  }
  if (v.length > CONTACT_MESSAGE_MAX) return `Не больше ${CONTACT_MESSAGE_MAX} символов`
  return null
}

export function createContactRouter({ mailer, config }) {
  const router = Router()

  router.post('/contact', async (req, res) => {
    const body = req.body ?? {}
    const nameError = validateContactName(body.name)
    const emailError = validateEmail(body.email)
    const messageError = validateContactMessage(body.message)
    assertValid({
      name: nameError,
      email: emailError
        ? emailError === 'Введите корректный email'
          ? 'Введите корректный email, например name@example.com'
          : emailError
        : null,
      message: messageError,
    })

    if (!config.mail.enabled) {
      throw new HttpError(
        503,
        'MAIL_NOT_CONFIGURED',
        'Отправка писем на сервере не настроена. Задайте SMTP_HOST (и при необходимости SMTP_USER/SMTP_PASS) в окружении API.',
      )
    }
    if (!config.mail.contactTo) {
      throw new HttpError(
        503,
        'MAIL_NOT_CONFIGURED',
        'Адрес для обращений не задан. Укажите CONTACT_EMAIL в окружении API.',
      )
    }

    const name = String(body.name).trim()
    const email = normalizeEmail(body.email)
    const message = String(body.message).trim()

    try {
      const result = await mailer.sendContactMessage({ name, email, message })
      if (!result.sent) {
        throw new HttpError(
          503,
          'MAIL_NOT_CONFIGURED',
          'Отправка писем на сервере не настроена. Попробуйте позже.',
        )
      }
    } catch (err) {
      if (err instanceof HttpError) throw err
      if (err?.code === 'MAIL_NOT_CONFIGURED') {
        throw new HttpError(503, 'MAIL_NOT_CONFIGURED', err.message)
      }
      throw new HttpError(
        502,
        'MAIL_SEND_FAILED',
        'Не удалось отправить сообщение. Попробуйте позже.',
      )
    }

    res.json({ ok: true, message: 'Сообщение отправлено. Ответим в течении рабочей недели.' })
  })

  return router
}
