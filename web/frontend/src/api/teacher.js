import { api } from './http'
import { toNotification, toTeacherCourse, toTeacherItem, toTeacherModule, toTeacherQuestion } from './mappers'

const TYPE_PLURAL = { lesson: 'lessons', homework: 'homeworks', test: 'tests' }

/* ---------- Курсы и редактор ---------- */

export async function getCourses() {
  const data = await api.get('/api/teacher/courses')
  return (data.items ?? []).map((item) => toTeacherCourse(item))
}

export async function createCourse({ title, description, categoryId, category, level, hours, cover }) {
  const body = { title, description }
  if (categoryId !== undefined && categoryId !== null && categoryId !== '') body.categoryId = Number(categoryId)
  else if (category) body.category = category
  if (level) body.level = level
  if (hours !== undefined) body.durationHours = Number(hours)
  if (cover !== undefined) body.cover = Number(cover)
  const data = await api.post('/api/teacher/courses', body)
  return toTeacherCourse(data.course, data.modules ?? [])
}

export async function getCourse(courseId) {
  const data = await api.get(`/api/teacher/courses/${courseId}`)
  return toTeacherCourse(data.course, data.modules ?? [])
}

export async function updateCourse(courseId, patch) {
  const body = { ...patch }
  if (body.categoryId !== undefined && body.categoryId !== null && body.categoryId !== '') {
    body.categoryId = Number(body.categoryId)
  }
  const data = await api.patch(`/api/teacher/courses/${courseId}`, body)
  return toTeacherCourse(data.course)
}

export async function deleteCourse(courseId) {
  return api.delete(`/api/teacher/courses/${courseId}`)
}

/* ---------- Модули ---------- */

export async function addModule(courseId, title = 'Новый модуль') {
  const data = await api.post(`/api/teacher/courses/${courseId}/modules`, { title })
  return toTeacherModule(data.module)
}

export async function renameModule(moduleId, title) {
  const data = await api.patch(`/api/teacher/modules/${moduleId}`, { title })
  return toTeacherModule(data.module)
}

export async function deleteModule(moduleId) {
  return api.delete(`/api/teacher/modules/${moduleId}`)
}

export async function moveModule(moduleId, dir) {
  const data = await api.post(`/api/teacher/modules/${moduleId}/move`, { dir })
  return (data.modules ?? []).map(toTeacherModule)
}

/* ---------- Элементы модуля (lesson, homework, test) ---------- */

export async function addItem(moduleId, type, body = {}) {
  const plural = TYPE_PLURAL[type]
  const data = await api.post(`/api/teacher/modules/${moduleId}/${plural}`, body)
  return toTeacherItem(data.item)
}

export async function updateItem(type, itemId, patch) {
  const plural = TYPE_PLURAL[type]
  const data = await api.patch(`/api/teacher/${plural}/${itemId}`, patch)
  return toTeacherItem(data.item)
}

export async function deleteItem(type, itemId) {
  const plural = TYPE_PLURAL[type]
  return api.delete(`/api/teacher/${plural}/${itemId}`)
}

export async function moveItem(type, itemId, dir) {
  const plural = TYPE_PLURAL[type]
  const data = await api.post(`/api/teacher/${plural}/${itemId}/move`, { dir })
  return (data.modules ?? []).map(toTeacherModule)
}

/* ---------- Вопросы теста ---------- */

export async function addQuestion(testId, body) {
  const data = await api.post(`/api/teacher/tests/${testId}/questions`, body)
  return toTeacherQuestion(data.question)
}

export async function updateQuestion(questionId, body) {
  const data = await api.patch(`/api/teacher/questions/${questionId}`, body)
  return toTeacherQuestion(data.question)
}

export async function deleteQuestion(questionId) {
  return api.delete(`/api/teacher/questions/${questionId}`)
}

/* ---------- Студенты, заявки, журнал, проверка, нарушения ---------- */

export async function getCourseStudents(courseId, status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : ''
  return api.get(`/api/teacher/courses/${courseId}/students${qs}`)
}

export async function getRequests() {
  const data = await api.get('/api/teacher/requests')
  return data.items ?? []
}

export async function updateEnrollment(enrollmentId, status) {
  const data = await api.patch(`/api/teacher/enrollments/${enrollmentId}`, { status })
  return data.enrollment
}

export async function getStudentDetail(studentId, courseId) {
  const qs = courseId ? `?course=${courseId}` : ''
  return api.get(`/api/teacher/students/${studentId}${qs}`)
}

export async function getGradebook(courseId) {
  return api.get(`/api/teacher/gradebook?course=${courseId}`)
}

export async function getSubmissions(params = {}) {
  const search = new URLSearchParams()
  if (params.course && params.course !== 'all') search.set('course', String(params.course))
  if (params.status && params.status !== 'all') search.set('status', params.status)
  if (params.student) search.set('student', String(params.student))
  const qs = search.toString()
  const data = await api.get(`/api/teacher/submissions${qs ? `?${qs}` : ''}`)
  return data.items ?? []
}

export async function getSubmission(id) {
  const data = await api.get(`/api/teacher/submissions/${id}`)
  return data.submission
}

export async function reviewSubmission(id, { status, grade, feedback }) {
  const data = await api.patch(`/api/teacher/submissions/${id}`, { status, grade, feedback })
  return data.submission
}

export async function getViolations(params = {}) {
  const search = new URLSearchParams()
  if (params.course) search.set('course', String(params.course))
  if (params.student) search.set('student', String(params.student))
  if (params.test) search.set('test', String(params.test))
  const qs = search.toString()
  const data = await api.get(`/api/teacher/violations${qs ? `?${qs}` : ''}`)
  return data.items ?? []
}

export async function getNotifications(params = {}) {
  const search = new URLSearchParams()
  if (params.kind) search.set('kind', params.kind)
  if (params.limit) search.set('limit', String(params.limit))
  const qs = search.toString()
  const data = await api.get(`/api/teacher/notifications${qs ? `?${qs}` : ''}`)
  return {
    items: (data.items ?? []).map(toNotification),
    unread: data.unread ?? 0,
  }
}

export async function readAllNotifications() {
  return api.post('/api/notifications/read-all', {})
}
