// Чистые функции кабинета администратора.

/** «2026-11-28» → «28.11.2026». */
export function formatDate(iso) {
  const [year, month, day] = iso.split('-')
  return `${day}.${month}.${year}`
}

/** Статус пользователя для отображения и фильтра: blocked | pending | active. */
export function userStatus(user) {
  if (user.isBlocked) return 'blocked'
  if (user.role === 'teacher' && user.approval === 'pending') return 'pending'
  return 'active'
}

export const statusMeta = {
  active: { label: 'Активен', tone: 'blue' },
  pending: { label: 'Ждёт одобрения', tone: 'flame' },
  blocked: { label: 'Заблокирован', tone: 'truffle' },
}

/** «Фамилия Имя Отчество» → «Имя Фамилия». */
export function displayName(fullName) {
  const [last, first] = fullName.split(' ')
  return first ? `${first} ${last}` : last
}

/** Статус курса для отображения: блокировка важнее черновика/публикации. */
export function courseStatus(course) {
  return course.isBlocked ? 'blocked' : course.status
}

const translitMap = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

/** Адрес категории из названия: «Финансы и учёт» → «finansy-i-uchet». */
export function slugify(text) {
  return text
    .toLowerCase()
    .split('')
    .map((char) => translitMap[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
