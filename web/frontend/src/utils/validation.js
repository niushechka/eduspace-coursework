const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateEmail(value) {
  const email = value.trim()
  if (!email) return 'Введите адрес почты'
  if (!EMAIL_RE.test(email)) return 'Введите корректный адрес почты'
  return ''
}

export function validatePassword(value) {
  if (!value) return 'Введите пароль'
  if (value.length < 8) return 'Минимум 8 символов'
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
