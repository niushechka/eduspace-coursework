import { api } from './http'

/** Публичный список преподавателей с открытыми курсами (GET /api/teachers). */
export async function fetchTeachers() {
  const data = await api.get('/api/teachers', { auth: false })
  return data.items ?? []
}
