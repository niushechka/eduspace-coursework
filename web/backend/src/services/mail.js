// Отправка писем. Без SMTP в dev/test — лог в консоль (как fallback), API не падает.
import { fullName } from './names.js'

/**
 * @param {{ config: { mail: { enabled: boolean, from: string, host?: string, port?: number, user?: string, pass?: string }, isTest?: boolean } }} deps
 */
export function createMailer({ config }) {
  /** В тестах — копия последних писем (без секретов в логах продакшена). */
  const outbox = []

  async function sendMail({ to, subject, text, html }) {
    const payload = { to, subject, text, html: html ?? null, from: config.mail.from }

    if (config.isTest) {
      outbox.push(payload)
      return { sent: false, reason: 'test_outbox', ...payload }
    }

    if (!config.mail.enabled) {
      console.log(`[mail] SMTP не настроен — письмо не отправлено to=${to} subject="${subject}"`)
      console.log(`[mail] text:\n${text}`)
      return { sent: false, reason: 'not_configured', ...payload }
    }

    // SMTP без внешней библиотеки: пока только лог. Подключение nodemailer — по SMTP_HOST.
    console.log(
      `[mail] SMTP=${config.mail.host}:${config.mail.port} — отправка пока через лог (nodemailer не подключён) to=${to} subject="${subject}"`,
    )
    console.log(`[mail] text:\n${text}`)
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

  return { sendMail, sendTeacherApplicationRejected, sendPasswordReset, sendEmailVerification, outbox }
}
