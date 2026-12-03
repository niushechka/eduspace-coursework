// Серверная валидация входных данных. Сообщения — на русском.
import { badRequest } from './errors.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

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

export function validateName(value, label, { required = true, maxLength = PERSON_NAME_LIMIT } = {}) {
  const v = str(value)
  if (!v) return required ? `${label} обязательно для заполнения` : null
  if (v.length > maxLength) return `${label} не должно быть длиннее ${maxLength} символов`
  if (!PERSON_NAME_RE.test(v)) return `${label} может содержать только буквы и дефис`
  return null
}

export function validateEmail(value) {
  const v = normalizeEmail(value)
  if (!v) return 'Укажите email'
  if (v.length > 254 || !EMAIL_RE.test(v)) return 'Введите корректный email'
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
