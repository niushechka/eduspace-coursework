// Серверная валидация входных данных. Сообщения — на русском.
import { badRequest } from './errors.js'

/** Совпадает с фронтом (`PERSON_NAME_LIMIT` в web/frontend/src/utils/validation.js). */
export const PERSON_NAME_LIMIT = 50
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

export const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase()

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Буквы (кириллица, латиница и др.) + диакритика и дефис; без цифр и прочих символов. */
const PERSON_NAME_RE = /^[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*$/u

/** Локальная часть: латиница, цифры, `.` `-` `_`; без `..` и без `.` по краям. */
function isValidEmailLocal(local) {
  if (!local || local.length > 64) return false
  if (!/^[a-zA-Z0-9._-]+$/.test(local)) return false
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false
  return true
}

/** Домен: латиница/цифры/дефис в метках, точки-разделители, без хвостовой точки, TLD ≥ 2 букв. */
function isValidEmailDomain(domain) {
  if (!domain || domain.length > 253) return false
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false
  const labels = domain.split('.')
  if (labels.length < 2) return false
  for (const label of labels) {
    if (!label || label.length > 63) return false
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label)) return false
  }
  const tld = labels[labels.length - 1]
  return /^[a-zA-Z]{2,}$/.test(tld)
}

export function validateName(value, label, { required = true, maxLength = PERSON_NAME_LIMIT } = {}) {
  const v = str(value)
  if (!v) return required ? `${label} обязательно для заполнения` : null
  if (v.length > maxLength) return `${label} не должно быть длиннее ${maxLength} символов`
  if (!PERSON_NAME_RE.test(v)) return `${label} может содержать только буквы и дефис`
  return null
}

/**
 * Email: ровно один `@`; без пробелов и разделителей `,;:<>()[]\\`;
 * локальная часть — латиница/цифры/`.`/`-`/`_`; домен — практичные латинские метки.
 */
export function validateEmail(value) {
  const raw = String(value ?? '')
  if (!raw.trim()) return 'Укажите email'
  // Пробелы и невидимые пробельные символы (в т.ч. по краям) запрещены — не «чистим», а отклоняем.
  if (/\s/.test(raw)) return 'Введите корректный email'
  if (raw.length > 254) return 'Введите корректный email'
  if ((raw.match(/@/g) || []).length !== 1) return 'Введите корректный email'
  if (/[,;:<>()[\]\\]/.test(raw)) return 'Введите корректный email'

  const at = raw.indexOf('@')
  const local = raw.slice(0, at)
  const domain = raw.slice(at + 1).toLowerCase()
  if (!isValidEmailLocal(local) || !isValidEmailDomain(domain)) return 'Введите корректный email'
  return null
}

export function validatePassword(value) {
  if (typeof value !== 'string' || !value) return 'Укажите пароль'
  if (value.length < PASSWORD_MIN) return 'Пароль должен содержать не менее 8 символов'
  if (value.length > PASSWORD_MAX) return 'Пароль не должен быть длиннее 128 символов'
  if (!/\d/.test(value)) return 'Пароль должен содержать хотя бы одну цифру'
  return null
}

/** Бросает 400 с полями, если в errors есть хотя бы одна ошибка. */
export function assertValid(errors) {
  const fields = Object.fromEntries(Object.entries(errors).filter(([, msg]) => msg))
  if (Object.keys(fields).length > 0) {
    throw badRequest('Проверьте правильность заполнения полей', fields)
  }
}

export function validateRegistration(body = {}) {
  assertValid({
    firstName: validateName(body.firstName, 'Имя'),
    lastName: validateName(body.lastName, 'Фамилия'),
    middleName: validateName(body.middleName, 'Отчество', { required: false }),
    email: validateEmail(body.email),
    password: validatePassword(body.password),
    role: ['student', 'teacher'].includes(body.role) ? null : 'Выберите роль: студент или преподаватель',
  })
  return {
    firstName: str(body.firstName),
    lastName: str(body.lastName),
    middleName: str(body.middleName) || null,
    email: normalizeEmail(body.email),
    password: body.password,
    role: body.role,
  }
}

export const toId = (value) => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null
}
