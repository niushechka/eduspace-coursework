/** Буква с точкой: «Виктория» → «В.»; пустая строка → ''. */
function nameInitial(part) {
  const trimmed = String(part ?? '').trim()
  return trimmed ? `${trimmed[0].toLocaleUpperCase('ru-RU')}.` : ''
}

/**
 * Компактный вид ФИО в шапке и списках: «Фамилия И.О.».
 * Без отчества — «Фамилия И.»; без имени — только фамилия (или инициалы, если фамилии нет).
 */
export function formatShortFio(user) {
  if (!user) return ''
  const last = String(user.lastName ?? '').trim()
  const initials = `${nameInitial(user.firstName)}${nameInitial(user.middleName)}`
  return [last, initials].filter(Boolean).join(' ')
}

/** Склонение по числу: plural(5, 'урок', 'урока', 'уроков') → «уроков». */
export function plural(n, one, few, many) {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last > 1 && last < 5) return few
  if (last === 1) return one
  return many
}

/** Число с подписью: pluralize(3, 'урок', 'урока', 'уроков') → «3 урока». */
export function pluralize(n, one, few, many) {
  return `${n} ${plural(n, one, few, many)}`
}

/** Размер файла в байтах → «3,2 КБ». */
export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} Б`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0).replace('.', ',')} КБ`
  return `${(kb / 1024).toFixed(1).replace('.', ',')} МБ`
}

/** Секунды → «12:47». */
export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Приветствие по времени суток. */
export function greeting(hour) {
  if (hour < 5) return 'Доброй ночи'
  if (hour < 12) return 'Доброе утро'
  if (hour < 18) return 'Добрый день'
  return 'Добрый вечер'
}

/** «2026-11-30T14:05:00Z» → «14:05:09». */
export function formatClockTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** ISO → «30 ноября, 14:05». */
export function formatDateTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  return `${day}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
}
