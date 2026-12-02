// Отправка писем. Без SMTP в dev/test — лог в консоль (как fallback), API не падает.
import { fullName } from './names.js'

/**
 * @param {{ config: { mail: { enabled: boolean, from: string, host?: string, port?: number, user?: string, pass?: string }, isTest?: boolean } }} deps
 */
export function createMailer({ config }) {
  async function sendMail({ to, subject, text, html }) {
    const payload = { to, subject, text, html: html ?? null, from: config.mail.from }

    if (!config.mail.enabled) {
      if (!config.isTest) {
        console.log(`[mail] SMTP не настроен — письмо не отправлено to=${to} subject="${subject}"`)
        console.log(`[mail] text:\n${text}`)
      }
      return { sent: false, reason: 'not_configured', ...payload }
    }

    // SMTP без внешней библиотеки: пока только лог. Подключение nodemailer — по SMTP_HOST.
    if (!config.isTest) {
      console.log(
        `[mail] SMTP=${config.mail.host}:${config.mail.port} — отправка пока через лог (nodemailer не подключён) to=${to} subject="${subject}"`,
      )
      console.log(`[mail] text:\n${text}`)
    }
    return { sent: false, reason: 'smtp_stub', ...payload }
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

  return { sendMail, sendTeacherApplicationRejected }
}
