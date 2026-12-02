// Бизнес-логика авторизации: регистрация, вход, профиль, смена пароля.
import { HttpError, badRequest, conflict, forbidden, unauthorized } from '../errors.js'
import {
  assertValid,
  normalizeEmail,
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

export function createAuthService({ prisma, tokens, limiter, config }) {
  const findUserById = (id) => prisma.user.findUnique({ where: { id }, include: { role: true } })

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
          // студент получает доступ сразу, преподаватель ждёт одобрения администратора
          teacherApproved: false,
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

    const session = await tokens.createSession(user, { remember: false, ...meta })
    return { user: toPublicUser(user), session }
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

  return { register, login, refresh, updateProfile, getProfile, setAvatar, removeAvatar, changePassword, findUserById }
}
