// Middleware авторизации: authenticate, requireRole, requireApproved.
import { forbidden, unauthorized } from '../errors.js'
import { toPublicUser } from '../services/userMapper.js'

/**
 * Проверяет Bearer access-токен, активность сессии и актуальное состояние пользователя в БД
 * (поэтому блокировка и смена роли действуют сразу, а не через 15 минут).
 * Кладёт в req.user публичный профиль и req.sid — идентификатор текущей сессии.
 */
export function createAuthenticate({ prisma, tokens }) {
  return async function authenticate(req, _res, next) {
    const header = req.get('authorization') ?? ''
    const [scheme, token] = header.split(' ')
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized()

    const { userId, sid } = tokens.verifyAccessToken(token)

    if (!(await tokens.isSessionActive(sid, userId))) {
      throw unauthorized('Сессия завершена. Войдите заново', 'SESSION_REVOKED')
    }
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { role: true }, omit: { avatar: true } })
    if (!user) throw unauthorized()
    if (user.isBlocked) throw forbidden('Учётная запись заблокирована', 'ACCOUNT_BLOCKED')

    // avatar не грузим на каждый запрос (до ~400 КБ); /me и профиль читают его отдельно
    req.user = toPublicUser(user, { avatar: false })
    req.sid = sid
    next()
  }
}

/** Доступ только перечисленным ролям. Используется после authenticate. */
export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden()
    next()
  }

/** Преподаватель должен быть одобрен администратором. Используется после authenticate. */
export function requireApproved(req, _res, next) {
  if (req.user?.status === 'pending') {
    throw forbidden('Ваша учётная запись ожидает проверки администратором', 'TEACHER_NOT_APPROVED')
  }
  if (req.user?.status !== 'active') throw forbidden('Учётная запись недоступна', 'ACCOUNT_INACTIVE')
  next()
}
