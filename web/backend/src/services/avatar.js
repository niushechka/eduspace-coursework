// Валидация фото профиля. Принимаем data URL; тип определяем по сигнатуре (magic bytes),
// заявленному в data URL mime не доверяем.
import { HttpError, badRequest } from '../errors.js'

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

export function detectImageMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png'
  }
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp'
  }
  return null
}

const invalid = (message) => badRequest(message, { image: message }, 'INVALID_AVATAR')

/**
 * Принимает значение поля image (data URL), возвращает нормализованный data URL.
 * Бросает 400 (неверный формат/тип) или 413 (размер после декодирования больше maxBytes).
 */
export function parseAvatarDataUrl(value, maxBytes) {
  if (typeof value !== 'string' || !value) throw invalid('Передайте изображение в поле image')
  const comma = value.indexOf(',')
  const header = comma > 0 && comma < 100 ? value.slice(0, comma) : ''
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64$/i.exec(header)
  if (!m) throw invalid('Изображение должно быть в формате data URL (base64)')
  if (!ALLOWED.includes(m[1].toLowerCase())) throw invalid('Допустимы только JPEG, PNG и WebP')

  const b64 = value.slice(comma + 1)
  if (!b64 || b64.length % 4 !== 0 || !BASE64_RE.test(b64)) throw invalid('Некорректные данные изображения (base64)')

  const approx = (b64.length / 4) * 3
  if (approx - 2 > maxBytes) throw tooLarge(maxBytes)
  const buf = Buffer.from(b64, 'base64')
  if (buf.length > maxBytes) throw tooLarge(maxBytes)

  const mime = detectImageMime(buf)
  if (!mime) throw invalid('Файл не является изображением JPEG, PNG или WebP')
  return `data:${mime};base64,${buf.toString('base64')}`
}

const tooLarge = (maxBytes) =>
  new HttpError(413, 'AVATAR_TOO_LARGE', `Фото слишком большое: максимум ${Math.round(maxBytes / 1024)} КБ`, {
    image: `Максимум ${Math.round(maxBytes / 1024)} КБ`,
  })
