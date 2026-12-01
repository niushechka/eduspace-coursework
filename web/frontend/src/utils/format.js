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

/** Текущие дата и время → «1 декабря, 18:40». Вызывать только из обработчиков событий. */
export function nowLabel() {
  const now = new Date()
  const date = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return `${date}, ${time}`
}

/** Приветствие по времени суток. */
export function greeting(hour) {
  if (hour < 5) return 'Доброй ночи'
  if (hour < 12) return 'Доброе утро'
  if (hour < 18) return 'Добрый день'
  return 'Добрый вечер'
}
