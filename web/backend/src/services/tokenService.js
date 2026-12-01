// Access JWT и refresh-токены (хранится только HMAC-хэш, ротация при каждом обновлении).
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { unauthorized } from '../errors.js'

const DAY_MS = 24 * 60 * 60 * 1000

export function createTokenService({ prisma, config }) {
  const hashRefresh = (raw) => crypto.createHmac('sha256', config.refresh.secret).update(raw).digest('hex')

  const refreshTtlMs = (remember) => (remember ? config.refresh.rememberTtlDays : config.refresh.ttlDays) * DAY_MS

  /** Короткоживущий access-токен. sid — идентификатор сессии (family_id refresh-токенов). */
  function signAccessToken(user, sid) {
    return jwt.sign({ sid, role: user.role.code }, config.jwt.accessSecret, {
      algorithm: 'HS256',
      subject: String(user.id),
      expiresIn: config.jwt.accessTtlSeconds,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    })
  }

  /** Возвращает { sub, sid, exp } или бросает 401. */
  function verifyAccessToken(token) {
    try {
      const payload = jwt.verify(token, config.jwt.accessSecret, {
        algorithms: ['HS256'],
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
      })
      return { userId: Number(payload.sub), sid: payload.sid, exp: payload.exp }
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw unauthorized('Срок действия токена истёк', 'TOKEN_EXPIRED')
      }
      throw unauthorized('Недействительный токен')
    }
  }

  const newRawRefresh = () => crypto.randomBytes(48).toString('base64url')

  /** Новая сессия: создаёт первый refresh-токен нового семейства. */
  async function createSession(user, { remember, ip, userAgent }) {
    const raw = newRawRefresh()
    const familyId = crypto.randomUUID()
    const ttl = refreshTtlMs(remember)
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashRefresh(raw),
        remember,
        expiresAt: new Date(Date.now() + ttl),
        userAgent: userAgent?.slice(0, 255) ?? null,
        ip: ip?.slice(0, 64) ?? null,
      },
    })
    return {
      familyId,
      refreshToken: raw,
      remember,
      accessToken: signAccessToken(user, familyId),
      refreshMaxAgeMs: remember ? ttl : null, // null — session-cookie
    }
  }

  /**
   * Ротация: старый refresh отзывается, выдаётся новый в том же семействе.
   * Повторное предъявление уже ротированного токена считается кражей — вся сессия отзывается.
   */
  async function rotate(rawToken, { ip, userAgent }) {
    if (!rawToken) throw unauthorized('Сессия не найдена. Войдите заново', 'REFRESH_INVALID')

    const record = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefresh(rawToken) },
      include: { user: { include: { role: true } } },
    })
    if (!record) throw unauthorized('Сессия не найдена. Войдите заново', 'REFRESH_INVALID')

    const now = new Date()

    if (record.revokedAt) {
      const wasRotated = record.replacedBy !== null
      const outsideGrace = now.getTime() - record.revokedAt.getTime() > config.refresh.reuseGraceMs
      if (wasRotated && outsideGrace) {
        await revokeFamily(record.familyId) // возможная кража токена
      }
      throw unauthorized('Сессия недействительна. Войдите заново', 'REFRESH_REUSED')
    }
    if (record.expiresAt <= now) throw unauthorized('Сессия истекла. Войдите заново', 'REFRESH_EXPIRED')
    if (record.user.isBlocked) {
      await revokeFamily(record.familyId)
      throw unauthorized('Учётная запись заблокирована', 'ACCOUNT_BLOCKED')
    }

    const raw = newRawRefresh()
    const ttl = refreshTtlMs(record.remember)

    const created = await prisma.$transaction(async (tx) => {
      // Условный апдейт защищает от одновременной ротации одного и того же токена
      const { count } = await tx.refreshToken.updateMany({
        where: { id: record.id, revokedAt: null },
        data: { revokedAt: now },
      })
      if (count !== 1) return null
      const next = await tx.refreshToken.create({
        data: {
          userId: record.userId,
          familyId: record.familyId,
          tokenHash: hashRefresh(raw),
          remember: record.remember,
          expiresAt: new Date(now.getTime() + ttl), // скользящее окно
          userAgent: userAgent?.slice(0, 255) ?? null,
          ip: ip?.slice(0, 64) ?? null,
        },
      })
      await tx.refreshToken.update({ where: { id: record.id }, data: { replacedBy: next.id } })
      return next
    })
    if (!created) throw unauthorized('Сессия недействительна. Войдите заново', 'REFRESH_REUSED')

    return {
      user: record.user,
      familyId: record.familyId,
      refreshToken: raw,
      accessToken: signAccessToken(record.user, record.familyId),
      refreshMaxAgeMs: record.remember ? ttl : null,
    }
  }

  const revokeFamily = (familyId) =>
    prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } })

  /** Выход: отзывает сессию по предъявленному refresh-токену (идемпотентно). */
  async function revokeByRawToken(rawToken) {
    if (!rawToken) return
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashRefresh(rawToken) } })
    if (record) await revokeFamily(record.familyId)
  }

  const revokeAllForUser = (userId, exceptFamilyId) =>
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(exceptFamilyId ? { NOT: { familyId: exceptFamilyId } } : {}) },
      data: { revokedAt: new Date() },
    })

  /** Сессия жива, пока в семействе есть неотозванный и непросроченный refresh-токен. */
  async function isSessionActive(familyId, userId) {
    if (!familyId) return false
    const alive = await prisma.refreshToken.findFirst({
      where: { familyId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    })
    return Boolean(alive)
  }

  /** Удаление давно просроченных/отозванных токенов (вызывается периодически). */
  const purgeExpired = () =>
    prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date(Date.now() - DAY_MS) } },
          { revokedAt: { lt: new Date(Date.now() - 7 * DAY_MS) } },
        ],
      },
    })

  return {
    signAccessToken,
    verifyAccessToken,
    createSession,
    rotate,
    revokeFamily,
    revokeByRawToken,
    revokeAllForUser,
    isSessionActive,
    purgeExpired,
  }
}
