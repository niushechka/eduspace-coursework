// Хэширование паролей через scrypt (node:crypto, без нативных зависимостей).
// Формат хэша: scrypt$N$r$p$соль(base64)$хэш(base64)
import crypto from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(crypto.scrypt)

const N = 16384 // стоимость (CPU/память ~16 МБ)
const R = 8
const P = 1
const KEY_LEN = 64

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const key = await scrypt(password, salt, KEY_LEN, { N, r: R, p: P })
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$')
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, n, r, p, saltB64, hashB64] = parts
  const expected = Buffer.from(hashB64, 'base64')
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  })
  return crypto.timingSafeEqual(key, expected)
}

// Заглушка для выравнивания времени ответа, когда пользователь не найден.
let dummyHashPromise
export function dummyVerify(password) {
  dummyHashPromise ??= hashPassword('dummy-password-1')
  return dummyHashPromise.then((hash) => verifyPassword(password, hash))
}
