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

/** Заявка на разблокировку заблокированного курса. */
export async function requestCourseUnblock(courseId, message = '') {
  const data = await api.post(`/api/teacher/courses/${courseId}/unblock-request`, { message })
  return data.unblockRequest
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

/** move: число ±1 (шаг) или { dir } / { toIndex } (0-based абсолютный индекс). */
export async function moveModule(moduleId, move) {
  const body = typeof move === 'number' ? { dir: move } : move
  const data = await api.post(`/api/teacher/modules/${moduleId}/move`, body)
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

export const MAX_LESSON_VIDEO_MB = 200
export const LESSON_VIDEO_EXTENSIONS = ['mp4', 'webm']
export const MAX_LESSON_VIDEO_BYTES = MAX_LESSON_VIDEO_MB * 1024 * 1024

/** Длительность видео в секундах через HTMLVideoElement (для подстановки durationMin). */
export function readVideoDurationSeconds(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      const seconds = video.duration
      URL.revokeObjectURL(url)
      if (!Number.isFinite(seconds) || seconds <= 0) {
        reject(new Error('Не удалось определить длительность видео'))
        return
      }
      resolve(seconds)
    }
    video.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Не удалось прочитать видеофайл'))
    }
    video.src = url
  })
}

export function validateLessonVideoFile(file) {
  const name = file?.name ?? ''
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  if (!LESSON_VIDEO_EXTENSIONS.includes(ext)) {
    return `Тип файла не поддерживается. Допустимы: ${LESSON_VIDEO_EXTENSIONS.join(', ')}`
  }
  if (!file.size) return 'Файл пустой'
  if (file.size > MAX_LESSON_VIDEO_BYTES) return `Видео больше ${MAX_LESSON_VIDEO_MB} МБ`
  return ''
}

/** Загружает видео урока; durationSeconds — из метаданных файла на клиенте. */
export async function uploadLessonVideo(lessonId, file, durationSeconds) {
  const problem = validateLessonVideoFile(file)
  if (problem) {
    const err = new Error(problem)
    err.fields = { video: problem }
    throw err
  }
  const params = new URLSearchParams()
  if (file.name) params.set('name', file.name)
  if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
    params.set('durationSeconds', String(Math.round(durationSeconds)))
  }
  const data = await api.putBinary(`/api/teacher/lessons/${lessonId}/video?${params}`, file, {
    contentType: file.type || (file.name.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4'),
  })
  return toTeacherItem(data.item)
}

export async function removeLessonVideo(lessonId) {
  const data = await api.delete(`/api/teacher/lessons/${lessonId}/video`)
  return toTeacherItem(data.item)
}

export async function deleteItem(type, itemId) {
  const plural = TYPE_PLURAL[type]
  return api.delete(`/api/teacher/${plural}/${itemId}`)
}

/** move: число ±1 (шаг) или { dir } / { toIndex } (0-based абсолютный индекс в модуле). */
export async function moveItem(type, itemId, move) {
  const plural = TYPE_PLURAL[type]
  const body = typeof move === 'number' ? { dir: move } : move
  const data = await api.post(`/api/teacher/${plural}/${itemId}/move`, body)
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

export async function readNotification(id) {
  return api.post(`/api/notifications/${id}/read`, {})
}
