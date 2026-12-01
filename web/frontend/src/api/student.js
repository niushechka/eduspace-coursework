import { api } from './http'
import { toCertificate, toNotification } from './mappers'

export async function getDashboard() {
  const data = await api.get('/api/student/dashboard')
  return {
    ...data,
    notifications: (data.notifications ?? []).map(toNotification),
  }
}

export async function getCourses() {
  const data = await api.get('/api/student/courses')
  return data.items ?? []
}

export async function getCourse(courseId) {
  return api.get(`/api/student/courses/${courseId}`)
}

export async function requestEnrollment(courseId) {
  const data = await api.post('/api/enrollments', { courseId: Number(courseId) })
  return data.enrollment
}

export async function cancelEnrollment(courseId) {
  const data = await api.delete(`/api/enrollments/${courseId}`)
  return data.enrollment
}

export async function getLesson(lessonId) {
  return api.get(`/api/lessons/${lessonId}`)
}

export async function markLessonDone(lessonId) {
  return api.post(`/api/lessons/${lessonId}/progress`, {})
}

export async function unmarkLessonDone(lessonId) {
  return api.delete(`/api/lessons/${lessonId}/progress`)
}

export async function getHomework(hwId) {
  return api.get(`/api/homeworks/${hwId}`)
}

export async function submitHomework(hwId, { content = '', files = [] }) {
  // пустой список файлов не передаём: формат «файл» может быть не разрешён для задания
  const body = files.length > 0 ? { content, files } : { content }
  const data = await api.post(`/api/homeworks/${hwId}/submission`, body)
  return data.submission
}

export async function getNotifications(limit = 30) {
  const data = await api.get(`/api/notifications?limit=${limit}`)
  return {
    items: (data.items ?? []).map(toNotification),
    unread: data.unread ?? 0,
  }
}

export async function readAllNotifications() {
  return api.post('/api/notifications/read-all', {})
}

export async function readNotification(id) {
  return api.post(`/api/notifications/${id}/read`, {})
}

export async function getCertificates() {
  const data = await api.get('/api/student/certificates')
  return (data.items ?? []).map(toCertificate)
}

export async function checkCertificate(number) {
  const data = await api.get(`/api/certificates/${encodeURIComponent(number)}`, { auth: false })
  return toCertificate(data.certificate)
}
