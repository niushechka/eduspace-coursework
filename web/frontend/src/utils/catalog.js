// Справочник фильтров и сортировки каталога курсов (соответствует параметрам API /api/courses).

export const levels = ['Начальный', 'Средний', 'Продвинутый']

export const durations = [
  { value: 'short', label: 'до 20 ч', test: (hours) => hours <= 20 },
  { value: 'medium', label: '20–40 ч', test: (hours) => hours > 20 && hours <= 40 },
  { value: 'long', label: '40+ ч', test: (hours) => hours > 40 },
]

export const sortOptions = [
  { value: 'popular', label: 'Сначала популярные' },
  { value: 'title', label: 'По названию' },
  { value: 'hours', label: 'Сначала короткие' },
]

/**
 * Локальный поиск каталога как GET /api/courses?q=:
 * название/описание — по всей строке; ФИО преподавателя — каждое слово запроса
 * должно встречаться в имени или полном ФИО (порядок слов не важен).
 */
export function matchesCatalogQuery(course, query) {
  const term = String(query ?? '').trim().toLowerCase()
  if (!term) return true

  const title = String(course.title ?? '').toLowerCase()
  const description = String(course.description ?? '').toLowerCase()
  if (title.includes(term) || description.includes(term)) return true

  const teacherHaystack = [course.teacher, course.teacherFullName]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  if (!teacherHaystack) return false

  return term.split(/\s+/).filter(Boolean).every((token) => teacherHaystack.includes(token))
}
