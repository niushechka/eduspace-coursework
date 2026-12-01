// Защита от перебора пароля: счётчик неудач по ключу «ip + email» хранится в БД
// (таблица login_attempts), поэтому переживает перезапуск и работает при нескольких репликах API.
import { tooMany } from '../errors.js'

export function createLoginLimiter({ prisma, config }) {
  const { maxAttempts, lockMinutes } = config.loginLimit
  const keyOf = (ip, email) => `${ip ?? 'unknown'}|${email}`.slice(0, 400)

  /** Бросает 429, если ключ сейчас заблокирован. */
  async function assertNotLocked(ip, email) {
    const row = await prisma.loginAttempt.findUnique({ where: { key: keyOf(ip, email) } })
    if (row?.lockedUntil && row.lockedUntil > new Date()) {
      const retryAfterSec = Math.ceil((row.lockedUntil.getTime() - Date.now()) / 1000)
      throw tooMany(
        `Слишком много неудачных попыток входа. Повторите через ${Math.ceil(retryAfterSec / 60)} мин.`,
        retryAfterSec,
      )
    }
  }

  async function registerFailure(ip, email) {
    const key = keyOf(ip, email)
    const row = await prisma.loginAttempt.findUnique({ where: { key } })
    // Если прошлая блокировка истекла — счёт начинается заново
    const expired = row?.lockedUntil && row.lockedUntil <= new Date()
    const failCount = (row && !expired ? row.failCount : 0) + 1
    const lockedUntil = failCount >= maxAttempts ? new Date(Date.now() + lockMinutes * 60_000) : null
    await prisma.loginAttempt.upsert({
      where: { key },
      create: { key, failCount, lockedUntil },
      update: { failCount, lockedUntil },
    })
  }

  const reset = (ip, email) => prisma.loginAttempt.deleteMany({ where: { key: keyOf(ip, email) } })

  const purgeOld = () =>
    prisma.loginAttempt.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } })

  return { assertNotLocked, registerFailure, reset, purgeOld }
}
