import { api } from './http'
import { toCatalogCourse } from './mappers'

export async function fetchCategories() {
  const data = await api.get('/api/categories', { auth: false })
  return data.items ?? []
}

export async function fetchCourses(params = {}) {
  const search = new URLSearchParams()
  if (params.q) search.set('q', params.q)
  if (params.category) search.set('category', String(params.category))
  if (params.level) search.set('level', params.level)
  if (params.duration) search.set('duration', params.duration)
  if (params.sort) search.set('sort', params.sort)
  if (params.page) search.set('page', String(params.page))
  if (params.perPage) search.set('perPage', String(params.perPage))
  const qs = search.toString()
  const data = await api.get(`/api/courses${qs ? `?${qs}` : ''}`, { auth: false })
  return {
    ...data,
    items: (data.items ?? []).map(toCatalogCourse),
  }
}

export async function fetchAllCatalogCourses() {
  const first = await fetchCourses({ perPage: 100, page: 1 })
  if ((first.pages ?? 1) <= 1) return first.items
  const rest = await Promise.all(
    Array.from({ length: first.pages - 1 }, (_, i) => fetchCourses({ perPage: 100, page: i + 2 })),
  )
  return [...first.items, ...rest.flatMap((page) => page.items)]
}

export async function fetchCourse(id) {
  // Публичная карточка: токен опционален (optionalAuth на бэке), но если есть — шлём для enrollment
  const data = await api.get(`/api/courses/${encodeURIComponent(id)}`)
  const raw = data.course
  return {
    ...toCatalogCourse(raw),
    teacherFullName: raw.teacher?.fullName ?? raw.teacher?.name ?? '',
    modules: raw.modules ?? [],
    enrollment: raw.enrollment ?? null,
  }
}
