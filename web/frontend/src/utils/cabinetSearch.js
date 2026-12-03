// Поиск по кабинету: чистые функции без зависимостей от React и данных приложения.
// Индекс — плоский массив записей, его собирает buildIndex(роль, источники); чтобы добавить
// новый вид результатов, достаточно положить записи в sources.* или добавить раздел в SECTIONS.
//
// Запись индекса: { id, group, title, hint, keywords, to?, action?, popular? }

export const GROUPS = [
  { id: 'sections', label: 'Разделы' },
  { id: 'courses', label: 'Курсы' },
  { id: 'categories', label: 'Категории' },
  { id: 'items', label: 'Уроки и задания' },
  { id: 'people', label: 'Люди' },
  { id: 'actions', label: 'Действия' },
]

export const MAX_RESULTS = 8

/** Страница всех результатов: /search?q=запрос[&type=группа][&page=N]. */
export const SEARCH_PATH = '/search'

/** Разделы кабинета по ролям: заголовок, пояснение, адрес и ключевые слова/синонимы. */
const SECTIONS = {
  student: [
    { title: 'Главная', hint: 'ближайшие дедлайны и недавние оценки', to: '/dashboard', keywords: 'дашборд обзор сводка старт дедлайны сроки оценки' },
    { title: 'Каталог курсов', hint: 'все курсы и запись на них', to: '/catalog', keywords: 'курс курсы каталог записаться запись найти курс подписаться' },
    { title: 'Мои курсы', hint: 'курсы, на которые вы записаны', to: '/my-courses', keywords: 'мои курсы записан записи подписки' },
    { title: 'Обучение', hint: 'уроки и прогресс по курсам', to: '/learning', keywords: 'урок уроки обучение видео прогресс продолжить учиться лекции материалы' },
    { title: 'Тесты', hint: 'тесты по курсам и результаты', to: '/tests', keywords: 'экзамен тест тесты баллы попытки результаты проверка знаний', popular: false },
    { title: 'Домашние задания', hint: 'сдача работ и оценки преподавателя', to: '/homework', keywords: 'оценки оценка задания дз домашка домашнее практика сдать работа работы', popular: true },
    { title: 'Профиль', hint: 'личные данные и смена пароля', to: '/profile', keywords: 'пароль почта email имя фамилия профиль аватар фото личные данные телефон настройки аккаунт', popular: true },
    { title: 'Уведомления', hint: 'события по курсам и заданиям', to: '/notifications', keywords: 'уведомления уведомление колокольчик новости события прочитать' },
    { title: 'Сертификаты', hint: 'ваши сертификаты о прохождении курсов', to: '/profile/certificates', keywords: 'сертификат сертификаты диплом мои сертификаты pdf скачать', popular: true },
    { title: 'Проверить сертификат', hint: 'проверка подлинности по номеру', to: '/certificates', keywords: 'сертификат сертификаты диплом проверить проверка подлинность номер' },
  ],
  teacher: [
    { title: 'Конструктор курсов', hint: 'ваши курсы, модули и материалы', to: '/teacher/courses', keywords: 'курс курсы конструктор модули уроки редактор программа черновик публикация', popular: true },
    { title: 'Создать курс', hint: 'новый курс с нуля', to: '/teacher/courses/new', keywords: 'новый создать курс добавить курс' },
    { title: 'Проверка работ', hint: 'работы студентов на проверке', to: '/teacher/review', keywords: 'проверка работ проверить дз домашние задания домашка оценить доработка сдано очередь', popular: true },
    { title: 'Студенты и заявки', hint: 'состав курсов и заявки на запись', to: '/teacher/students', keywords: 'студенты студент заявки заявка запись ученики исключить принять', popular: true },
    { title: 'Журнал и статистика', hint: 'оценки и успеваемость студентов', to: '/teacher/gradebook', keywords: 'журнал оценки баллы статистика успеваемость ведомость' },
    { title: 'Уведомления', hint: 'заявки, работы и нарушения', to: '/notifications', keywords: 'уведомления уведомление колокольчик новости события прочитать заявки работы' },
    { title: 'Профиль', hint: 'личные данные и смена пароля', to: '/profile', keywords: 'пароль почта email имя фамилия профиль аватар фото личные данные настройки аккаунт' },
  ],
  admin: [
    { title: 'Пользователи', hint: 'учётные записи, роли и блокировки', to: '/admin/users', keywords: 'пользователи пользователь студенты преподаватели заявки роли блокировка почта аккаунты', popular: true },
    { title: 'Категории курсов', hint: 'справочник категорий каталога', to: '/admin/categories', keywords: 'категории категория справочник каталог разделы', popular: true },
    { title: 'Курсы и уроки', hint: 'модерация курсов и жалобы', to: '/admin/courses', keywords: 'курсы курс уроки модерация жалобы блокировка контент', popular: true },
    { title: 'Уведомления', hint: 'события модерации и заявок', to: '/notifications', keywords: 'уведомления уведомление колокольчик новости события прочитать' },
    { title: 'Профиль', hint: 'личные данные и смена пароля', to: '/profile', keywords: 'пароль почта email имя фамилия профиль аватар фото личные данные настройки аккаунт' },
  ],
}

const LOGOUT = {
  id: 'action:logout',
  group: 'actions',
  title: 'Выйти',
  hint: 'завершить сеанс и выйти из аккаунта',
  keywords: 'выход выйти разлогиниться выйти из аккаунта завершить сеанс logout',
  action: 'logout',
}

/* ---------- Нормализация ---------- */

const fold = (text) => String(text ?? '').toLowerCase().replace(/ё/g, 'е')

/** Нижний регистр, ё→е, всё кроме букв и цифр — в пробелы, пробелы схлопнуты. */
export const normalize = (text) => fold(text).replace(/[^a-zа-я0-9]+/g, ' ').trim()

const tokensOf = (query) => normalize(query).split(' ').filter(Boolean)

/* ---------- Индекс ---------- */

const entry = (group, id, title, hint, keywords, extra) => ({
  id: `${group}:${id}`,
  group,
  title,
  hint,
  keywords: keywords ?? '',
  ...extra,
})

/**
 * Собирает индекс для роли ('student' | 'teacher' | 'admin').
 * sources (все поля необязательны):
 *   courses:    [{ id, title, category?, teacher?, level?, hours?, to }]
 *   categories: [{ id, title, hint?, to }]
 *   items:      [{ id, type: 'lesson'|'test'|'homework', title, course, to }]
 *   people:     [{ id, title, hint?, keywords?, to }]
 */
export function buildIndex(role, sources = {}) {
  const index = []

  for (const section of SECTIONS[role] ?? []) {
    index.push(
      entry('sections', section.to, section.title, section.hint, section.keywords, {
        to: section.to,
        popular: Boolean(section.popular),
      }),
    )
  }

  for (const course of sources.courses ?? []) {
    const hint = ['Курс', course.category, course.teacher].filter(Boolean).join(' — ')
    index.push(
      entry('courses', course.id, course.title, hint, `курс ${course.category ?? ''} ${course.teacher ?? ''}`, {
        to: course.to,
        meta: [course.level, course.hours ? `${course.hours} ч` : null].filter(Boolean),
      }),
    )
  }

  for (const category of sources.categories ?? []) {
    index.push(
      entry('categories', category.id, category.title, category.hint ?? 'Категория курсов', 'категория', {
        to: category.to,
      }),
    )
  }

  const typeLabel = { lesson: 'Урок', test: 'Тест', homework: 'Домашнее задание' }
  for (const item of sources.items ?? []) {
    index.push(
      entry('items', item.id, item.title, `${typeLabel[item.type] ?? 'Материал'} — ${item.course}`, '', {
        to: item.to,
      }),
    )
  }

  for (const person of sources.people ?? []) {
    index.push(
      entry('people', person.id, person.title, person.hint ?? '', person.keywords ?? '', { to: person.to }),
    )
  }

  index.push(LOGOUT)
  return index
}

/** Быстрые запросы для страницы результатов (пустой запрос и «Ничего не найдено»). */
const QUICK_QUERIES = {
  student: ['Сертификаты', 'Домашние задания', 'Профиль'],
  teacher: ['Проверка работ', 'Студенты', 'Курсы'],
  admin: ['Пользователи', 'Категории', 'Курсы'],
}

export const quickQueries = (role) => QUICK_QUERIES[role] ?? QUICK_QUERIES.student

/** Популярные запросы для пустого поля: записи, помеченные popular. */
export function popularEntries(index, limit = 3) {
  return index.filter((item) => item.popular).slice(0, limit)
}

/* ---------- Поиск ---------- */

// Вес совпадения токена: [начало слова, подстрока, основа без последней буквы]
const WEIGHTS = {
  title: [6, 4, 3],
  keywords: [5, 3, 2.5],
  hint: [2, 1, 0],
}

function matchToken(token, text, [prefixW, partW, stemW]) {
  if (!text) return 0
  const words = text.split(' ')
  if (words.some((word) => word.startsWith(token))) return prefixW
  if (token.length >= 2 && text.includes(token)) return partW
  // «сертификаты» ↔ «сертификат», «пароля» ↔ «пароль»
  if (stemW && token.length >= 6) {
    const stem = token.slice(0, -1)
    if (words.some((word) => word.startsWith(stem))) return stemW
  }
  return 0
}

function scoreEntry(row, tokens) {
  let total = 0
  for (const token of tokens) {
    const best = Math.max(
      matchToken(token, row.titleNorm, WEIGHTS.title),
      matchToken(token, row.keywordsNorm, WEIGHTS.keywords),
      matchToken(token, row.hintNorm, WEIGHTS.hint),
    )
    if (best === 0) return 0
    total += best
  }
  if (row.item.group === 'sections') total += 0.5
  if (row.titleNorm === tokens.join(' ')) total += 3
  return total
}

const prepared = new WeakMap()

function prepare(index) {
  let list = prepared.get(index)
  if (!list) {
    list = index.map((item) => ({
      item,
      titleNorm: normalize(item.title),
      keywordsNorm: normalize(item.keywords),
      hintNorm: normalize(item.hint),
    }))
    prepared.set(index, list)
  }
  return list
}

/**
 * Ищет по индексу: каждое слово запроса должно найтись в названии, ключевых словах или пояснении.
 * Возвращает до `limit` лучших записей, сгруппированных (порядок групп — GROUPS):
 * { total, groups: [{ id, label, options: [{ item, position }] }] }, position — сквозной номер для навигации.
 */
export function searchIndex(index, query, limit = MAX_RESULTS) {
  const tokens = tokensOf(query)
  if (tokens.length === 0) return { total: 0, groups: [] }

  const best = prepare(index)
    .map((row, order) => ({ item: row.item, order, score: scoreEntry(row, tokens) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)

  return groupResults(best.map((row) => row.item))
}

/** Все результаты без ограничения по числу (для страницы поиска), сгруппированные как searchIndex. */
export const searchAll = (index, query) => searchIndex(index, query, Infinity)

/** Раскладывает записи по группам в порядке GROUPS и нумерует их сквозным position. */
export function groupResults(items) {
  let position = 0
  const groups = []
  for (const group of GROUPS) {
    const inGroup = items.filter((item) => item.group === group.id)
    if (inGroup.length === 0) continue
    groups.push({
      id: group.id,
      label: group.label,
      options: inGroup.map((item) => ({ item, position: position++ })),
    })
  }
  return { total: position, groups }
}

/* ---------- Подсветка ---------- */

/**
 * Делит заголовок на части [{ text, match }]: совпавшие с запросом куски помечены match.
 * Длина строки при сравнении сохраняется (только регистр и ё→е).
 */
export function highlightParts(text, query) {
  const source = String(text ?? '')
  const folded = fold(source)
  const ranges = []

  for (const token of tokensOf(query)) {
    let needle = token
    if (!folded.includes(needle) && token.length >= 6) needle = token.slice(0, -1)
    let pos = folded.indexOf(needle)
    while (pos !== -1) {
      ranges.push([pos, pos + needle.length])
      pos = folded.indexOf(needle, pos + needle.length)
    }
  }

  if (ranges.length === 0) return [{ text: source, match: false }]

  ranges.sort((a, b) => a[0] - b[0])
  const merged = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }

  const parts = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({ text: source.slice(cursor, start), match: false })
    parts.push({ text: source.slice(start, end), match: true })
    cursor = end
  }
  if (cursor < source.length) parts.push({ text: source.slice(cursor), match: false })
  return parts
}
