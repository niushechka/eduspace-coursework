/** Тексты и режим ConfirmDialog записи на курс в зависимости от роли. */

const ROLE_LABEL = {
  teacher: 'преподаватель',
  admin: 'администратор',
}

/**
 * @param {object|null|undefined} account — текущий пользователь (или null для гостя)
 * @param {string} courseTitle
 * @returns {{ title: string, message: string, confirmLabel: string, busyLabel: string, mode: 'login'|'enroll'|'switch' }}
 */
export function enrollDialogFor(account, courseTitle) {
  const titleQuoted = `«${courseTitle}»`

  if (!account) {
    return {
      title: 'Записаться на курс?',
      message: `Вы уверены, что хотите записаться на курс ${titleQuoted}?`,
      confirmLabel: 'Войти и записаться',
      busyLabel: 'Отправляем…',
      mode: 'login',
    }
  }

  if (account.role === 'student') {
    return {
      title: 'Записаться на курс?',
      message: `Вы уверены, что хотите записаться на курс ${titleQuoted}?`,
      confirmLabel: 'Записаться',
      busyLabel: 'Отправляем…',
      mode: 'enroll',
    }
  }

  const roleLabel = ROLE_LABEL[account.role] ?? 'сотрудник платформы'
  return {
    title: 'Выйти и войти как студент?',
    message: `Запись на курсы доступна только студентам. Сейчас вы вошли как ${roleLabel}. Выйти и войти под учётной записью студента, чтобы записаться на курс ${titleQuoted}?`,
    confirmLabel: 'Выйти и войти как студент',
    busyLabel: 'Выходим…',
    mode: 'switch',
  }
}

/** Путь возврата после входа — страница курса в каталоге (id или стабильный slug). */
export function catalogCoursePath(course) {
  const key = course?.slug ?? course?.id
  return key != null && key !== '' ? `/catalog/${key}` : '/catalog'
}

/**
 * Общий сценарий ConfirmDialog записи:
 * login/switch → /login с from; enroll → onEnroll(course); иначе переход на страницу курса.
 * @returns {'login'|'switch'|'enroll'|'redirect'}
 */
export async function resolveEnrollConfirm({ mode, course, navigate, logout, onEnroll }) {
  const from = catalogCoursePath(course)

  if (mode === 'login') {
    navigate('/login', { state: { from } })
    return 'login'
  }

  if (mode === 'switch') {
    await logout()
    navigate('/login', { state: { from } })
    return 'switch'
  }

  if (onEnroll) {
    await onEnroll(course)
    return 'enroll'
  }

  navigate(from)
  return 'redirect'
}
