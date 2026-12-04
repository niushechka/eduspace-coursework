// Бизнес-логика авторизации: регистрация, вход, профиль, смена пароля, сброс пароля, подтверждение email.
import crypto from 'node:crypto'
import { HttpError, badRequest, conflict, forbidden, unauthorized } from '../errors.js'
import {
  assertValid,
  normalizeEmail,
  validateEmail,
  validateName,
  validatePassword,
  validateRegistration,
} from '../validation.js'
import { dummyVerify, hashPassword, verifyPassword } from './password.js'
import { parseAvatarDataUrl } from './avatar.js'
import { fullName } from './names.js'
import { notifyAdmins } from './notifications.js'
import { toPublicUser } from './userMapper.js'

const INVALID_CREDENTIALS = 'Неверный email или пароль'
const EMAIL_NOT_VERIFIED = 'Подтвердите email'
const VERIFY_GENERIC_OK =
  'Если аккаунт с таким email существует и ещё не подтверждён, мы отправили письмо'
const VERIFY_TOKEN_INVALID = 'Ссылка для подтверждения email недействительна или устарела'
const RESET_GENERIC_OK =
  'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля'
const RESET_TOKEN_INVALID = 'Ссылка для сброса пароля недействительна или устарела'
const REGISTER_CHECK_EMAIL = 'Проверьте почту — мы отправили ссылку для подтверждения email'

export function createAuthService({ prisma, tokens, limiter, resetLimiter, mailer, config }) {
  const hashOpaqueToken = (raw) =>
    crypto.createHmac('sha256', config.refresh.secret).update(raw).digest('hex')

  const frontendBase = () =>
    config.frontendOrigins[0] || (config.isProduction ? '' : 'http://localhost:5173')
  const findUserById = (id) => prisma.user.findUnique({ where: { id }, include: { role: true } })

  async function issueEmailVerification(user, meta = {}) {
    const raw = crypto.randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + config.emailVerification.ttlMinutes * 60_000)

    await prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      })
      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(raw),
          expiresAt,
          userAgent: meta.userAgent?.slice(0, 255) ?? null,
          ip: meta.ip?.slice(0, 64) ?? null,
        },
      })
    })

    const base = frontendBase().replace(/\/$/, '')
    const verifyUrl = `${base}/verify-email?token=${encodeURIComponent(raw)}`
    try {
      await mailer.sendEmailVerification(user, verifyUrl)
    } catch (err) {
      // Токен уже в БД — регистрация/resend не должны падать из‑за SMTP; письмо можно запросить снова.
      console.error(`[mail] не удалось отправить подтверждение email userId=${user.id}:`, err?.message || err)
    }
    return raw
  }

  async function register(body, meta) {
    const data = validateRegistration(body)

    const exists = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })
    if (exists) throw conflict('Пользователь с таким email уже зарегистрирован', { email: 'Этот email уже занят' }, 'EMAIL_TAKEN')

    const passwordHash = await hashPassword(data.password)
    let user
    try {
      user = await prisma.user.create({
        data: {
          email: data.email,
          passwordHash,
          firstName: data.firstName,
          lastName: data.lastName,
          middleName: data.middleName,
          role: { connect: { code: data.role } },
          // студент получает доступ сразу после verify, преподаватель ждёт ещё и одобрения администратора
          teacherApproved: false,
          emailVerifiedAt: null,
        },
        include: { role: true },
      })
    } catch (err) {
      // гонка двух одновременных регистраций с одним email
      if (err.code === 'P2002') {
        throw conflict('Пользователь с таким email уже зарегистрирован', { email: 'Этот email уже занят' }, 'EMAIL_TAKEN')
      }
      throw err
    }

    // Заявка преподавателя — уведомление всем администраторам
    if (data.role === 'teacher') {
      await notifyAdmins(prisma, {
        kind: 'teacher',
        title: `Новая заявка преподавателя: ${fullName(user)}`,
        body: user.email,
        link: '/admin/users',
      })
    }

    await issueEmailVerification(user, meta)

    // Сессию не создаём — вход только после подтверждения email
    return { user: toPublicUser(user), message: REGISTER_CHECK_EMAIL }
  }

  async function login({ email, password, remember }, meta) {
    const errors = {
      email: typeof email === 'string' && email.trim() ? null : 'Укажите email',
      password: typeof password === 'string' && password ? null : 'Укажите пароль',
    }
    assertValid(errors)

    const normalized = normalizeEmail(email)
    await limiter.assertNotLocked(meta.ip, normalized)

    const user = await prisma.user.findUnique({ where: { email: normalized }, include: { role: true } })
    // Для несуществующего пользователя тоже считаем хэш — одинаковое время ответа
    const ok = user ? await verifyPassword(password, user.passwordHash) : await dummyVerify(password)

    if (!user || !ok) {
      await limiter.registerFailure(meta.ip, normalized)
      throw unauthorized(INVALID_CREDENTIALS, 'INVALID_CREDENTIALS')
    }
    if (user.isBlocked) {
      throw forbidden('Учётная запись заблокирована. Обратитесь к администратору', 'ACCOUNT_BLOCKED')
    }
    if (!user.emailVerifiedAt) {
      throw forbidden(EMAIL_NOT_VERIFIED, 'EMAIL_NOT_VERIFIED')
    }

    await limiter.reset(meta.ip, normalized)
    const session = await tokens.createSession(user, { remember: remember === true, ...meta })
    return { user: toPublicUser(user), session }
  }

  async function updateProfile(userId, body = {}) {
    const data = {}
    const errors = {}
    for (const [key, label, required] of [
      ['firstName', 'Имя', true],
      ['lastName', 'Фамилия', true],
      ['middleName', 'Отчество', false],
    ]) {
      if (body[key] === undefined) continue
      errors[key] = validateName(body[key], label, { required })
      data[key] = typeof body[key] === 'string' ? body[key].trim() || null : null
    }
    assertValid(errors)
    if (Object.keys(data).length === 0) throw badRequest('Нет данных для обновления')

    const user = await prisma.user.update({ where: { id: userId }, data, include: { role: true } })
    return toPublicUser(user)
  }

  /** Профиль вместе с фото (authenticate фото не загружает). */
  async function getProfile(userId) {
    return toPublicUser(await findUserById(userId))
  }

  async function setAvatar(userId, image) {
    const avatar = parseAvatarDataUrl(image, config.avatarMaxBytes)
    const user = await prisma.user.update({ where: { id: userId }, data: { avatar }, include: { role: true } })
    return toPublicUser(user)
  }

  async function removeAvatar(userId) {
    const user = await prisma.user.update({ where: { id: userId }, data: { avatar: null }, include: { role: true } })
    return toPublicUser(user)
  }

  async function changePassword(userId, sid, { currentPassword, newPassword } = {}) {
    // Перебор текущего пароля ограничиваем тем же лимитером (ключ по пользователю)
    await limiter.assertNotLocked('pwd', String(userId))

    const user = await findUserById(userId)
    if (typeof currentPassword !== 'string' || !(await verifyPassword(currentPassword, user.passwordHash))) {
      await limiter.registerFailure('pwd', String(userId))
      throw new HttpError(400, 'INVALID_CURRENT_PASSWORD', 'Неверный текущий пароль', {
        currentPassword: 'Неверный текущий пароль',
      })
    }
    assertValid({ newPassword: validatePassword(newPassword) })
    if (newPassword === currentPassword) {
      throw badRequest('Новый пароль должен отличаться от текущего', {
        newPassword: 'Новый пароль должен отличаться от текущего',
      })
    }

    await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } })
    await limiter.reset('pwd', String(userId))
    // остальные устройства разлогиниваются, текущая сессия остаётся
    await tokens.revokeAllForUser(userId, sid)
  }

  async function refresh(rawToken, meta) {
    const result = await tokens.rotate(rawToken, meta)
    return { user: toPublicUser(result.user), session: result }
  }

  /**
   * Запрос сброса пароля. Всегда возвращает одинаковый ответ — не раскрываем, есть ли email в БД.
   * При найденном активном пользователе создаём одноразовый токен и шлём письмо со ссылкой.
   */
  async function requestPasswordReset({ email } = {}, meta = {}) {
    assertValid({ email: validateEmail(email) })
    const normalized = normalizeEmail(email)

    await resetLimiter.assertNotLocked(meta.ip, normalized)
    // Считаем каждую попытку (даже для несуществующего email), чтобы не спамить почту
    await resetLimiter.registerFailure(meta.ip, normalized)

    const user = await prisma.user.findUnique({ where: { email: normalized } })
    if (!user || user.isBlocked) {
      return { message: RESET_GENERIC_OK }
    }

    const raw = crypto.randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + config.passwordReset.ttlMinutes * 60_000)

    await prisma.$transaction(async (tx) => {
      // Старые неиспользованные токены этого пользователя больше не действуют
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      })
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(raw),
          expiresAt,
          userAgent: meta.userAgent?.slice(0, 255) ?? null,
          ip: meta.ip?.slice(0, 64) ?? null,
        },
      })
    })

    const base = frontendBase().replace(/\/$/, '')
    const resetUrl = `${base}/reset-password?token=${encodeURIComponent(raw)}`
    try {
      await mailer.sendPasswordReset(user, resetUrl)
    } catch (err) {
      console.error(`[mail] не удалось отправить сброс пароля userId=${user.id}:`, err?.message || err)
    }

    return { message: RESET_GENERIC_OK }
  }

  /** Установка нового пароля по одноразовому токену из письма. */
  async function resetPassword({ token, password } = {}, meta = {}) {
    const rawToken = typeof token === 'string' ? token.trim() : ''
    if (!rawToken) {
      throw badRequest(RESET_TOKEN_INVALID, { token: RESET_TOKEN_INVALID }, 'RESET_TOKEN_INVALID')
    }
    assertValid({ password: validatePassword(password) })

    // Лимит перебора токенов с одного IP (ключ без email)
    await resetLimiter.assertNotLocked(meta.ip, 'token')

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashOpaqueToken(rawToken) },
      include: { user: true },
    })

    const now = new Date()
    if (!record || record.usedAt || record.expiresAt <= now || record.user.isBlocked) {
      await resetLimiter.registerFailure(meta.ip, 'token')
      throw badRequest(RESET_TOKEN_INVALID, { token: RESET_TOKEN_INVALID }, 'RESET_TOKEN_INVALID')
    }

    const passwordHash = await hashPassword(password)
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (count !== 1) {
        throw badRequest(RESET_TOKEN_INVALID, { token: RESET_TOKEN_INVALID }, 'RESET_TOKEN_INVALID')
      }
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } })
      // Все выданные ранее ссылки сброса для этого пользователя гасим
      await tx.passwordResetToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: now },
      })
    })

    await tokens.revokeAllForUser(record.userId)
    await resetLimiter.reset(meta.ip, 'token')
    await resetLimiter.reset(meta.ip, record.user.email)

    return { message: 'Пароль обновлён. Войдите с новым паролем' }
  }

  /** Подтверждение email по одноразовому токену из письма. */
  async function verifyEmail({ token } = {}, meta = {}) {
    const rawToken = typeof token === 'string' ? token.trim() : ''
    if (!rawToken) {
      throw badRequest(VERIFY_TOKEN_INVALID, { token: VERIFY_TOKEN_INVALID }, 'VERIFY_TOKEN_INVALID')
    }

    await resetLimiter.assertNotLocked(meta.ip, 'verify-token')

    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashOpaqueToken(rawToken) },
      include: { user: true },
    })

    const now = new Date()
    if (!record || record.usedAt || record.expiresAt <= now || record.user.isBlocked) {
      await resetLimiter.registerFailure(meta.ip, 'verify-token')
      throw badRequest(VERIFY_TOKEN_INVALID, { token: VERIFY_TOKEN_INVALID }, 'VERIFY_TOKEN_INVALID')
    }

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (count !== 1) {
        throw badRequest(VERIFY_TOKEN_INVALID, { token: VERIFY_TOKEN_INVALID }, 'VERIFY_TOKEN_INVALID')
      }
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: record.user.emailVerifiedAt ?? now },
      })
      await tx.emailVerificationToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: now },
      })
    })

    await resetLimiter.reset(meta.ip, 'verify-token')
    await resetLimiter.reset(meta.ip, record.user.email)

    return { message: 'Email подтверждён. Теперь можно войти' }
  }

  /**
   * Повторная отправка письма. Ответ всегда одинаковый — не раскрываем наличие email.
   */
  async function resendEmailVerification({ email } = {}, meta = {}) {
    assertValid({ email: validateEmail(email) })
    const normalized = normalizeEmail(email)

    await resetLimiter.assertNotLocked(meta.ip, `verify|${normalized}`)
    await resetLimiter.registerFailure(meta.ip, `verify|${normalized}`)

    const user = await prisma.user.findUnique({ where: { email: normalized } })
    if (!user || user.isBlocked || user.emailVerifiedAt) {
      return { message: VERIFY_GENERIC_OK }
    }

    await issueEmailVerification(user, meta)
    return { message: VERIFY_GENERIC_OK }
  }

  const purgeExpiredResetTokens = () =>
    prisma.passwordResetToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
          { usedAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        ],
      },
    })

  const purgeExpiredVerificationTokens = () =>
    prisma.emailVerificationToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
          { usedAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        ],
      },
    })

  return {
    register,
    login,
    refresh,
    updateProfile,
    getProfile,
    setAvatar,
    removeAvatar,
    changePassword,
    requestPasswordReset,
    resetPassword,
    verifyEmail,
    resendEmailVerification,
    purgeExpiredResetTokens,
    purgeExpiredVerificationTokens,
    findUserById,
  }
}
