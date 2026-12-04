/** Буквы (кириллица, латиница и др.) + диакритика; для ФИО без пробелов. */
const PERSON_NAME_FORBIDDEN_RE = /[^\p{L}\p{M}-]/gu
const PERSON_NAME_VALID_RE = /^[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*$/u

/** Имя в форме «Связаться»: буквы, пробелы и дефис. */
const CONTACT_NAME_FORBIDDEN_RE = /[^\p{L}\p{M}\s-]/gu
const CONTACT_NAME_VALID_RE = /^[\p{L}\p{M}]+(?:[\s-][\p{L}\p{M}]+)*$/u

export const PERSON_NAME_LIMIT = 50
export const CONTACT_NAME_LIMIT = 100
export const CONTACT_MESSAGE_MIN = 10
export const CONTACT_MESSAGE_MAX = 2000
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128
export const ABOUT_LIMIT = 300
export const PHONE_DIGITS_MIN = 10
export const PHONE_DIGITS_MAX = 15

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

/**
 * Email: ровно один `@`; без пробелов и разделителей `,;:<>()[]\\`;
 * локальная часть — латиница/цифры/`.`/`-`/`_`; домен — практичные латинские метки.
 * Пустая строка успеха — как у остальных FE-валидаторов.
 */
export function validateEmail(value) {
  const raw = String(value ?? '')
  if (!raw.trim()) return 'Введите адрес почты'
  if (/\s/.test(raw)) return 'Введите корректный адрес почты'
  if (raw.length > 254) return 'Введите корректный адрес почты'
  if ((raw.match(/@/g) || []).length !== 1) return 'Введите корректный адрес почты'
  if (/[,;:<>()[\]\\]/.test(raw)) return 'Введите корректный адрес почты'

  const at = raw.indexOf('@')
  const local = raw.slice(0, at)
  const domain = raw.slice(at + 1).toLowerCase()
  if (!isValidEmailLocal(local) || !isValidEmailDomain(domain)) {
    return 'Введите корректный адрес почты'
  }
  return ''
}

export function validatePassword(value) {
  if (!value) return 'Введите пароль'
  if (value.length < PASSWORD_MIN) return 'Минимум 8 символов'
  if (value.length > PASSWORD_MAX) return `Не больше ${PASSWORD_MAX} символов`
  if (!/\d/.test(value)) return 'Добавьте хотя бы одну цифру'
  return ''
}

export function validatePasswordConfirm(password, confirm) {
  if (!confirm) return 'Повторите пароль'
  if (confirm !== password) return 'Пароли не совпадают'
  return ''
}

export function validateRequired(value, message) {
  return value.trim() ? '' : message
}

/** Убирает цифры и спецсимволы из Фамилии / Имени / Отчества. */
export function sanitizePersonName(value) {
  return String(value ?? '').replace(PERSON_NAME_FORBIDDEN_RE, '')
}

/**
 * Фамилия / Имя / Отчество: только буквы и дефис `-` (например «Анна-Мария»).
 * Отчество: `{ required: false }` — пустое допустимо, иначе те же правила.
 */
export function validatePersonName(
  value,
  { required = true, emptyMessage = 'Введите имя', label = 'Поле', maxLength = PERSON_NAME_LIMIT } = {},
) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) return required ? emptyMessage : ''
  if (trimmed.length > maxLength) return `Не больше ${maxLength} символов`
  if (!PERSON_NAME_VALID_RE.test(trimmed)) {
    return `${label} может содержать только буквы и дефис`
  }
  return ''
}

export function sanitizeContactName(value) {
  return String(value ?? '').replace(CONTACT_NAME_FORBIDDEN_RE, '').replace(/\s+/g, ' ')
}

export function validateContactName(value) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) return 'Введите имя'
  if (trimmed.length > CONTACT_NAME_LIMIT) return `Не больше ${CONTACT_NAME_LIMIT} символов`
  if (!CONTACT_NAME_VALID_RE.test(trimmed)) {
    return 'Имя может содержать только буквы, пробелы и дефис'
  }
  return ''
}

export function validateContactMessage(value) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) return 'Введите сообщение'
  if (trimmed.length < CONTACT_MESSAGE_MIN) {
    return `Сообщение слишком короткое: минимум ${CONTACT_MESSAGE_MIN} символов`
  }
  if (trimmed.length > CONTACT_MESSAGE_MAX) {
    return `Не больше ${CONTACT_MESSAGE_MAX} символов`
  }
  return ''
}

/** Телефон: опционально; универсальный формат + контроль числа цифр (пример в UI: +375…). */
export function sanitizePhone(value) {
  return String(value ?? '').replace(/[^\d+\s()-]/g, '')
}

export function validatePhone(value) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  if (!/^\+?[\d\s()-]+$/.test(text)) return 'Допустимы цифры, +, пробелы, скобки и дефис'
  const digits = text.replace(/\D/g, '')
  if (digits.length < PHONE_DIGITS_MIN || digits.length > PHONE_DIGITS_MAX) {
    return `Номер должен содержать от ${PHONE_DIGITS_MIN} до ${PHONE_DIGITS_MAX} цифр`
  }
  return ''
}
