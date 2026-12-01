import { api } from './http'
import { toAdminCourse, toAdminUser } from './mappers'

export async function getUsers(params = {}) {
  const search = new URLSearchParams()
  if (params.role && params.role !== 'all') search.set('role', params.role)
  if (params.status && params.status !== 'all') search.set('status', params.status)
  if (params.q) search.set('q', params.q)
  if (params.page) search.set('page', String(params.page))
  if (params.limit) search.set('limit', String(params.limit))
  const qs = search.toString()
  const data = await api.get(`/api/admin/users${qs ? `?${qs}` : ''}`)
  return {
    ...data,
    items: (data.items ?? []).map(toAdminUser),
  }
}

export async function updateUserStatus(id, status) {
  const data = await api.patch(`/api/admin/users/${id}/status`, { status })
  return toAdminUser(data.user)
}

export async function getCategories() {
  const data = await api.get('/api/admin/categories')
  return data.items ?? []
}

export async function createCategory({ name, description = '' }) {
  const data = await api.post('/api/admin/categories', { name, description })
  return data.category
}

export async function updateCategory(id, { name, description = '' }) {
  const data = await api.patch(`/api/admin/categories/${id}`, { name, description })
  return data.category
}

export async function deleteCategory(id) {
  return api.delete(`/api/admin/categories/${id}`)
}

export async function getCourses(params = {}) {
  const search = new URLSearchParams()
  if (params.q) search.set('q', params.q)
  if (params.category && params.category !== 'all') search.set('category', String(params.category))
  if (params.status && params.status !== 'all') search.set('status', params.status)
  const qs = search.toString()
  const data = await api.get(`/api/admin/courses${qs ? `?${qs}` : ''}`)
  return {
    items: (data.items ?? []).map(toAdminCourse),
    complaintCourses: data.complaintCourses ?? 0,
  }
}

export async function updateCourse(id, body) {
  const data = await api.patch(`/api/admin/courses/${id}`, body)
  return toAdminCourse(data.course)
}

export async function updateLesson(id, body) {
  const data = await api.patch(`/api/admin/lessons/${id}`, body)
  return data.lesson
}
