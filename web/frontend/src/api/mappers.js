// Преобразование ответов API в структуры, удобные для UI.
import { normalizeFormats } from '../utils/answerFormats'
import { toDateInputValue } from '../utils/teacher'

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

const PROFILE_PREFIX = 'eduspace.profile.'

function readExtras(id) {
  try {
    return JSON.parse(window.localStorage.getItem(PROFILE_PREFIX + id)) ?? {}
  } catch {
    return {}
  }
}

/** Телефон и «О себе» таблица users в БД не хранит — держим их локально на устройстве. */
export function saveProfileExtras(id, extras) {
  try {
    window.localStorage.setItem(PROFILE_PREFIX + id, JSON.stringify(extras))
  } catch {
    // localStorage недоступен — значения живут только до перезагрузки
  }
}

/** Пользователь API → пользователь UI. */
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

/** Пользователь API → строка списка / панель редактирования администратора. */
export function toAdminUser(apiUser) {
  const firstName = apiUser.firstName ?? ''
  const lastName = apiUser.lastName ?? ''
  const middleName = apiUser.middleName ?? ''
  return {
    id: apiUser.id,
    firstName,
    lastName,
    middleName,
    name: [lastName, firstName, middleName].filter(Boolean).join(' '),
    email: apiUser.email,
    role: apiUser.role,
    status: apiUser.status,
    registeredAt: String(apiUser.createdAt).slice(0, 10),
    isBlocked: apiUser.status === 'blocked',
    approval: apiUser.status === 'pending' ? 'pending' : 'approved',
    about: '',
  }
}

const COVER_LABELS = {
  python: 'Python',
  react: 'React',
  sql: 'SQL',
  ux: 'UX-исследования',
  english: 'Английский',
  algo: 'Алгоритмы',
  dataviz: 'Визуализация',
  ui: 'UI-дизайн',
  typo: 'Типографика',
}

/** Курс API → карточка каталога. */
export function toCatalogCourse(apiCourse) {
  return {
    id: apiCourse.id,
    slug: apiCourse.slug ?? String(apiCourse.id),
    title: apiCourse.title,
    description: apiCourse.description ?? '',
    coverLabel: COVER_LABELS[apiCourse.slug] ?? apiCourse.title,
    cover: apiCourse.cover ?? apiCourse.id % 6,
    category: apiCourse.category?.name ?? '',
    categoryId: apiCourse.category?.id ?? null,
    teacher: apiCourse.teacher?.name ?? '',
    teacherFullName: apiCourse.teacher?.fullName ?? apiCourse.teacher?.name ?? '',
    lessons: apiCourse.lessonsCount ?? 0,
    hours: apiCourse.hours ?? 0,
    level: apiCourse.level ?? 'Начальный',
    students: apiCourse.studentsCount ?? 0,
    status: apiCourse.status ?? 'published',
  }
}

/** ISO-дата → «Сегодня, 10:12» / «Вчера, 19:40» / «14 ноября, 18:22». */
export function formatRelativeDateTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((dayStart(new Date()) - dayStart(date)) / 86_400_000)
  if (diffDays === 0) return `Сегодня, ${time}`
  if (diffDays === 1) return `Вчера, ${time}`
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  return `${day}, ${time}`
}

/** ISO-дата → «14 ноября 2026». */
export function formatCertificateDate(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function toNotification(apiNote) {
  return {
    ...apiNote,
    when: apiNote.when ?? formatRelativeDateTime(apiNote.createdAt),
  }
}

export function toCertificate(apiCert) {
  return {
    ...apiCert,
    date: apiCert.date ?? formatCertificateDate(apiCert.issuedAt),
    score: apiCert.score ?? '—',
  }
}

export function toTeacherQuestion(q) {
  return {
    id: q.id,
    text: q.text ?? '',
    kind: q.kind ?? 'single',
    points: q.points ?? 1,
    explain: q.explanation ?? q.explain ?? '',
    options: (q.options ?? []).map((o) => ({
      id: o.id,
      text: o.text ?? '',
      correct: Boolean(o.correct ?? o.isCorrect),
    })),
  }
}

export function toTeacherItem(item) {
  if (item.type === 'homework') {
    return {
      ...item,
      due: toDateInputValue(item.due),
      description: item.description ?? '',
      max: item.max ?? 10,
      answerFormats: normalizeFormats(item.answerFormats),
    }
  }
  if (item.type === 'test') {
    return {
      ...item,
      description: item.description ?? '',
      passScore: item.passScore ?? 1,
      questions: (item.questions ?? []).map(toTeacherQuestion),
    }
  }
  return {
    ...item,
    content: item.content ?? '',
    minutes: item.minutes ?? 15,
    videoUrl: item.videoUrl ?? null,
    hasUploadedVideo: Boolean(item.hasUploadedVideo),
  }
}

export function toTeacherModule(mod) {
  return {
    ...mod,
    items: (mod.items ?? []).map(toTeacherItem),
  }
}

function teacherCountsFromApi(apiCourse) {
  if (apiCourse?.counts) return apiCourse.counts
  if (apiCourse?.lessonsCount == null && apiCourse?.testsCount == null && apiCourse?.homeworksCount == null) {
    return null
  }
  return {
    lessons: apiCourse.lessonsCount ?? 0,
    tests: apiCourse.testsCount ?? 0,
    homework: apiCourse.homeworksCount ?? 0,
  }
}

/** Курс API → кабинет преподавателя. modules передавать только когда структура реально загружена. */
export function toTeacherCourse(apiCourse, modules) {
  const course = {
    id: apiCourse.id,
    slug: apiCourse.slug ?? String(apiCourse.id),
    title: apiCourse.title,
    category: apiCourse.category?.name ?? '',
    categoryId: apiCourse.category?.id ?? null,
    description: apiCourse.description ?? '',
    level: apiCourse.level ?? 'Начальный',
    hours: apiCourse.hours ?? 0,
    status: apiCourse.displayStatus ?? (apiCourse.isBlocked ? 'blocked' : apiCourse.status ?? 'draft'),
    publishStatus: apiCourse.status ?? 'draft',
    isBlocked: Boolean(apiCourse.isBlocked),
    blockedReason: apiCourse.blockedReason ?? '',
    unblockRequest: apiCourse.unblockRequest ?? null,
    unblockRequestPending: Boolean(apiCourse.unblockRequestPending ?? apiCourse.unblockRequest),
    cover: apiCourse.cover ?? apiCourse.id % 6,
    counts: teacherCountsFromApi(apiCourse),
    studentsCount: apiCourse.studentsCount ?? 0,
    pendingRequests: apiCourse.pendingRequests ?? 0,
  }
  if (modules !== undefined) course.modules = (modules ?? []).map(toTeacherModule)
  return course
}

export function toAdminCourse(apiCourse) {
  return {
    ...apiCourse,
    categoryId: apiCourse.categoryId ?? apiCourse.category?.id ?? null,
    categoryName: apiCourse.category?.name ?? '',
    teacherId: apiCourse.teacherId ?? apiCourse.teacher?.id ?? null,
    teacherName: apiCourse.teacher?.name ?? '',
    status: apiCourse.isBlocked ? 'blocked' : apiCourse.status ?? 'draft',
    reason: apiCourse.reason ?? '',
    complaints: apiCourse.complaints ?? 0,
    complaintNote: apiCourse.complaintNote ?? '',
    unblockRequest: apiCourse.unblockRequest ?? null,
    unblockRequestPending: Boolean(apiCourse.unblockRequestPending ?? apiCourse.unblockRequest),
    modules: apiCourse.modules ?? [],
  }
}
