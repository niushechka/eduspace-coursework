// Преобразование ответов API в структуры, которые ждёт UI (моки). Все различия — только здесь.
import { courses as mockCourses } from '../data/catalog'

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

const PROFILE_PREFIX = 'eduspace.profile.'

function readExtras(id) {
  try {
    return JSON.parse(window.localStorage.getItem(PROFILE_PREFIX + id)) ?? {}
  } catch {
    return {}
  }
}

/** Телефон и «О себе» API пока не хранит — держим их локально (TODO: поля профиля на бэкенде). */
export function saveProfileExtras(id, extras) {
  try {
    window.localStorage.setItem(PROFILE_PREFIX + id, JSON.stringify(extras))
  } catch {
    // localStorage недоступен — значения живут только до перезагрузки
  }
}

/** Пользователь API → пользователь UI (добавляет phone, about, since, которых нет в API). */
export function toSessionUser(apiUser) {
  const created = new Date(apiUser.createdAt)
  const since = Number.isNaN(created.getTime()) ? '' : `с ${MONTHS[created.getMonth()]} ${created.getFullYear()}`
  const extras = readExtras(apiUser.id)
  return {
    ...apiUser,
    middleName: apiUser.middleName ?? '',
    avatarUrl: apiUser.avatarUrl ?? null,
    phone: extras.phone ?? '',
    about: extras.about ?? '',
    since,
  }
}

/** Пользователь API → строка списка администратора («Фамилия Имя Отчество», дата YYYY-MM-DD). */
export function toAdminUser(apiUser) {
  return {
    id: apiUser.id,
    name: [apiUser.lastName, apiUser.firstName, apiUser.middleName].filter(Boolean).join(' '),
    email: apiUser.email,
    role: apiUser.role,
    status: apiUser.status,
    registeredAt: String(apiUser.createdAt).slice(0, 10),
    isBlocked: apiUser.status === 'blocked',
    approval: apiUser.status === 'pending' ? 'pending' : 'approved',
    // TODO: описание заявки преподавателя бэкенд пока не хранит
    about: '',
  }
}

/** «Уровень: Средний. Длительность: 24 ч.» в конце описания курса → { level, hours, text }. */
function parseDescription(description = '') {
  const match = description.match(/\s*Уровень:\s*([^.]+)\.\s*Длительность:\s*(\d+)\s*ч\.?\s*$/)
  if (!match) return { text: description, level: null, hours: null }
  return { text: description.slice(0, match.index).trim(), level: match[1].trim(), hours: Number(match[2]) }
}

/**
 * Курс API → карточка каталога. Если название совпало с моковым курсом, берём его slug и обложку:
 * на slug завязаны записи и учебные материалы, которых в API пока нет (TODO).
 */
export function toCatalogCourse(apiCourse) {
  const mock = mockCourses.find((item) => item.title === apiCourse.title)
  const { text, level, hours } = parseDescription(apiCourse.description)
  return {
    id: apiCourse.id,
    slug: mock?.slug ?? String(apiCourse.id),
    title: apiCourse.title,
    description: text,
    coverLabel: mock?.coverLabel ?? apiCourse.title,
    cover: mock?.cover ?? apiCourse.id % 6,
    category: apiCourse.category.name,
    teacher: apiCourse.teacher.name,
    lessons: apiCourse.lessonsCount,
    hours: hours ?? mock?.hours ?? 0,
    level: level ?? mock?.level ?? 'Начальный',
    students: apiCourse.studentsCount,
  }
}
