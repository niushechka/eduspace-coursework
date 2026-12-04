// Отправка писем через SMTP (nodemailer). Без SMTP_HOST — лог в консоль (dev/test), API не падает.
import nodemailer from 'nodemailer'
import { fullName } from './names.js'

/**
 * @param {{ config: { mail: { enabled: boolean, from: string, host?: string, port?: number, secure?: boolean, user?: string, pass?: string, contactTo?: string }, isTest?: boolean } }} deps
 */
export function createMailer({ config }) {
  /** В тестах — копия последних писем (без секретов в логах продакшена). */
  const outbox = []

  let transporter = null
  if (config.mail.enabled && !config.isTest) {
    transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: Boolean(config.mail.secure),
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
    })
    console.log(
      `[mail] SMTP готов: ${config.mail.host}:${config.mail.port} from=${config.mail.from}` +
        (config.mail.contactTo ? ` contactTo=${config.mail.contactTo}` : ''),
    )
  } else if (!config.isTest) {
    console.log('[mail] SMTP_HOST не задан — письма только в лог (реальная доставка отключена)')
  }

  async function sendMail({ to, subject, text, html, replyTo }) {
    const payload = {
      to,
      subject,
      text,
      html: html ?? null,
      from: config.mail.from,
      replyTo: replyTo || undefined,
    }

    if (config.isTest) {
      outbox.push(payload)
      return { sent: false, reason: 'test_outbox', ...payload }
    }

    if (!config.mail.enabled || !transporter) {
      console.log(`[mail] SMTP не настроен — письмо не отправлено to=${to} subject="${subject}"`)
      console.log(`[mail] text:\n${text}`)
      return { sent: false, reason: 'not_configured', ...payload }
    }

    try {
      const info = await transporter.sendMail({
        from: config.mail.from,
        to,
        subject,
        text,
        html: html || undefined,
        replyTo: replyTo || undefined,
      })
      console.log(`[mail] отправлено to=${to} subject="${subject}" id=${info.messageId || '?'}`)
      return { sent: true, messageId: info.messageId, ...payload }
    } catch (err) {
      console.error(`[mail] ошибка SMTP to=${to} subject="${subject}":`, err?.message || err)
      const error = new Error('Не удалось отправить письмо')
      error.code = 'MAIL_SEND_FAILED'
      error.cause = err
      throw error
    }
  }

  async function sendTeacherApplicationRejected(user) {
    const name = fullName(user)
    const subject = 'Заявка на роль преподавателя отклонена'
    const text = [
      `Здравствуйте${name ? `, ${name}` : ''}!`,
      '',
      'Ваша заявка на роль преподавателя в EduSpace рассмотрена и отклонена.',
      'Учётная запись преподавателя не создана. Вы можете зарегистрироваться снова позже.',
      '',
      'С уважением,',
      'команда EduSpace',
    ].join('\n')
    return sendMail({ to: user.email, subject, text })
  }

  async function sendPasswordReset(user, resetUrl) {
    const name = fullName(user)
    const subject = 'Сброс пароля в EduSpace'
    const text = [
      `Здравствуйте${name ? `, ${name}` : ''}!`,
      '',
      'Мы получили запрос на сброс пароля для вашей учётной записи EduSpace.',
      'Перейдите по ссылке, чтобы задать новый пароль:',
      resetUrl,
      '',
      'Ссылка действует ограниченное время и может быть использована только один раз.',
      'Если вы не запрашивали сброс пароля, просто проигнорируйте это письмо.',
      '',
      'С уважением,',
      'команда EduSpace',
    ].join('\n')
    return sendMail({ to: user.email, subject, text })
  }

  async function sendEmailVerification(user, verifyUrl) {
    const name = fullName(user)
    const subject = 'Подтверждение email в EduSpace'
    const text = [
      `Здравствуйте${name ? `, ${name}` : ''}!`,
      '',
      'Вы зарегистрировались в EduSpace. Подтвердите email, перейдя по ссылке:',
      verifyUrl,
      '',
      'Ссылка действует ограниченное время и может быть использована только один раз.',
      'Если вы не регистрировались, просто проигнорируйте это письмо.',
      '',
      'С уважением,',
      'команда EduSpace',
    ].join('\n')
    return sendMail({ to: user.email, subject, text })
  }

  /** Обращение с формы «Связаться с нами» → CONTACT_EMAIL. */
  async function sendContactMessage({ name, email, message }) {
    const to = config.mail.contactTo
    if (!to) {
      const error = new Error('Адрес для обращений не настроен (CONTACT_EMAIL)')
      error.code = 'MAIL_NOT_CONFIGURED'
      throw error
    }
    const subject = `Обращение с сайта: ${name}`
    const text = [`${message}`, '', `От: ${name} <${email}>`].join('\n')
    return sendMail({ to, subject, text, replyTo: email })
  }

  return {
    sendMail,
    sendTeacherApplicationRejected,
    sendPasswordReset,
    sendEmailVerification,
    sendContactMessage,
    outbox,
  }
}
