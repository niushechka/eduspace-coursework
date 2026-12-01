// Серверная валидация входных данных. Сообщения — на русском.
import { badRequest } from './errors.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase()

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function validateName(value, label, { required = true } = {}) {
  const v = str(value)
  if (!v) return required ? `${label} обязательно для заполнения` : null
  if (v.length > 100) return `${label} не должно быть длиннее 100 символов`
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
  if (value.length < 8) return 'Пароль должен содержать не менее 8 символов'
  if (value.length > 128) return 'Пароль не должен быть длиннее 128 символов'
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
