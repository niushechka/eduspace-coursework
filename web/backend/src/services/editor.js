// Редактор курса преподавателя: чтение полного дерева курса, валидация полей и порядок элементов.
import { badRequest } from '../errors.js'
import { homeworkFormats, parseAnswerFormats } from './answerFormats.js'
import { LEVELS } from './dto.js'
import { isExternalVideoUrl, publicVideoUrl } from './lessonVideo.js'
import { percentToPoints } from './scoring.js'

const TYPE_ORDER = { lesson: 0, homework: 1, test: 2 }
export const byOrder = (a, b) => a.orderIndex - b.orderIndex || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.id - b.id

export const isWhole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
const toInt = (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value)

/** Строка из тела запроса (обрезанная) или undefined, если поле не передано. */
export function optString(body, key, { max = 5000, label = key, required = false } = {}) {
  if (body[key] === undefined) return undefined
  if (typeof body[key] !== 'string') throw badRequest('Некорректное значение', { [key]: `${label}: нужна строка` })
  const value = body[key].trim()
  if (required && !value) throw badRequest('Проверьте правильность заполнения полей', { [key]: `${label}: обязательное поле` })
  if (value.length > max) throw badRequest('Проверьте правильность заполнения полей', { [key]: `${label}: не длиннее ${max} символов` })
  return value
}

export function optInt(body, key, min, max, label = key, aliases = []) {
  const name = [key, ...aliases].find((k) => body[k] !== undefined)
  if (name === undefined) return undefined
  const value = toInt(body[name])
  if (!isWhole(value, min, max)) throw badRequest('Проверьте правильность заполнения полей', { [name]: `${label}: целое число от ${min} до ${max}` })
  return value
}

/** Поля курса. create = true: название, описание и категория обязательны. */
export async function parseCourseFields(prisma, body, { create }) {
  const data = {}
  const title = optString(body, 'title', { max: 120, label: 'Название', required: create })
  if (title !== undefined) {
    if (title.length < 3) throw badRequest('Проверьте правильность заполнения полей', { title: 'Название — не короче 3 символов' })
    data.title = title
  }
  const description = optString(body, 'description', { max: 5000, label: 'Описание', required: create })
  if (description !== undefined) {
    if (description.length < 20) throw badRequest('Проверьте правильность заполнения полей', { description: 'Опишите курс подробнее — не короче 20 символов' })
    data.description = description
  }
  if (body.categoryId !== undefined || body.category !== undefined || create) {
    const category = await prisma.category.findFirst({
      where: body.categoryId !== undefined ? { id: toInt(body.categoryId) } : { name: String(body.category ?? '') },
    })
    if (!category) throw badRequest('Выберите категорию', { category: 'Категория не найдена' })
    data.categoryId = category.id
  }
  if (body.level !== undefined) {
    if (!LEVELS.includes(body.level)) throw badRequest('Некорректный уровень', { level: `Допустимо: ${LEVELS.join(', ')}` })
    data.level = body.level
  }
  const hours = optInt(body, 'durationHours', 0, 1000, 'Длительность', ['hours'])
  if (hours !== undefined) data.durationHours = hours
  const cover = optInt(body, 'cover', 0, 99, 'Обложка')
  if (cover !== undefined) data.cover = cover
  return data
}

export function parseLessonFields(body, { create }) {
  const data = {}
  const title = optString(body, 'title', { max: 200, label: 'Название', required: !create })
  if (title !== undefined) data.title = title
  const content = optString(body, 'content', { max: 100_000, label: 'Содержание' })
  if (content !== undefined) data.content = content
  const minutes = optInt(body, 'minutes', 1, 600, 'Длительность', ['durationMin'])
  if (minutes !== undefined) data.durationMin = minutes
  if (body.videoUrl !== undefined) {
    // Через PATCH — только внешняя ссылка или очистка. Файлы загружаются отдельным эндпоинтом.
    const url = body.videoUrl === null ? '' : optString(body, 'videoUrl', { max: 500, label: 'Ссылка на видео' })
    if (url && !isExternalVideoUrl(url)) {
      throw badRequest('Проверьте правильность заполнения полей', { videoUrl: 'Нужна ссылка http(s) или загрузите файл' })
    }
    data.videoUrl = url || null
  }
  return data
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DEADLINE_YEARS = 5

const isValidDateOnly = (raw) => {
  if (!DATE_ONLY_RE.test(raw)) return false
  const [y, m, d] = raw.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

const moscowDateString = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(date)

const moscowDateYearsFromNow = (years = MAX_DEADLINE_YEARS, date = new Date()) => {
  const [y, m, d] = moscowDateString(date).split('-').map(Number)
  const next = new Date(Date.UTC(y + years, m - 1, d))
  const yyyy = String(next.getUTCFullYear()).padStart(4, '0')
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(next.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const parseDeadline = (value) => {
  if (value === null || value === '') return null
  const raw = String(value).trim()
  const now = new Date()
  // «2026-12-05» (поле даты) — конец дня по Москве, иначе полноценная ISO-дата
  if (DATE_ONLY_RE.test(raw)) {
    if (!isValidDateOnly(raw)) {
      throw badRequest('Проверьте правильность заполнения полей', { due: 'Некорректная дата дедлайна' })
    }
    const today = moscowDateString(now)
    if (raw < today) {
      throw badRequest('Проверьте правильность заполнения полей', { due: 'Дедлайн не может быть в прошлом' })
    }
    if (raw > moscowDateYearsFromNow(MAX_DEADLINE_YEARS, now)) {
      throw badRequest('Проверьте правильность заполнения полей', {
        due: `Дедлайн слишком далёкий — не дальше ${MAX_DEADLINE_YEARS} лет`,
      })
    }
    return new Date(`${raw}T23:59:00+03:00`)
  }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    throw badRequest('Проверьте правильность заполнения полей', { due: 'Некорректная дата дедлайна' })
  }
  if (date.getTime() < now.getTime()) {
    throw badRequest('Проверьте правильность заполнения полей', { due: 'Дедлайн не может быть в прошлом' })
  }
  const max = new Date(now)
  max.setFullYear(max.getFullYear() + MAX_DEADLINE_YEARS)
  if (date.getTime() > max.getTime()) {
    throw badRequest('Проверьте правильность заполнения полей', {
      due: `Дедлайн слишком далёкий — не дальше ${MAX_DEADLINE_YEARS} лет`,
    })
  }
  return date
}

export function parseHomeworkFields(body, { create }) {
  const data = {}
  const title = optString(body, 'title', { max: 200, label: 'Название', required: !create })
  if (title !== undefined) data.title = title
  const description = optString(body, 'description', { max: 10_000, label: 'Описание' })
  if (description !== undefined) data.description = description
  const dueKey = ['due', 'deadline'].find((k) => body[k] !== undefined)
  if (dueKey) {
    // Пустой due/deadline при сохранении не молча обнуляем — дедлайн обязателен (как на клиенте).
    if (body[dueKey] === null || body[dueKey] === '') {
      throw badRequest('Проверьте правильность заполнения полей', { due: 'Укажите дедлайн' })
    }
    data.deadline = parseDeadline(body[dueKey])
  }
  const max = optInt(body, 'max', 1, 100, 'Максимальный балл', ['maxScore'])
  if (max !== undefined) data.maxScore = max
  if (body.requirements !== undefined) {
    if (!Array.isArray(body.requirements) || body.requirements.length > 30 || body.requirements.some((r) => typeof r !== 'string' || r.length > 500)) {
      throw badRequest('Проверьте правильность заполнения полей', { requirements: 'Список строк (до 30 пунктов)' })
    }
    data.requirements = body.requirements.map((r) => r.trim()).filter(Boolean)
  }
  if (body.accept !== undefined) {
    if (!Array.isArray(body.accept) || body.accept.some((e) => typeof e !== 'string' || !/^\.?[a-z0-9]{1,10}$/i.test(e))) {
      throw badRequest('Проверьте правильность заполнения полей', { accept: 'Список расширений, например ["pdf", ".zip"]' })
    }
    data.accept = [...new Set(body.accept.map((e) => e.replace(/^\./, '').toLowerCase()))]
  }
  if (body.answerFormats !== undefined) data.answerFormats = parseAnswerFormats(body.answerFormats)
  return data
}

/** Поля теста; passScore — число верных ответов (как в интерфейсе), passingScore — проценты. total — число вопросов. */
export function parseTestFields(body, { create, total = 0 }) {
  const data = {}
  const title = optString(body, 'title', { max: 200, label: 'Название', required: !create })
  if (title !== undefined) data.title = title
  const description = optString(body, 'description', { max: 5000, label: 'Описание' })
  if (description !== undefined) data.description = description
  const limit = optInt(body, 'timeLimitMin', 1, 300, 'Время')
  if (limit !== undefined) data.timeLimitMin = limit
  const attempts = optInt(body, 'maxAttempts', 1, 10, 'Число попыток')
  if (attempts !== undefined) data.maxAttempts = attempts
  const percent = optInt(body, 'passingScore', 1, 100, 'Проходной балл (%)')
  if (percent !== undefined) data.passingScore = percent
  if (body.passScore !== undefined) {
    const points = optInt(body, 'passScore', 1, Math.max(total, 1), 'Проходной балл')
    data.passingScore = total > 0 ? Math.min(100, Math.round((points / total) * 100)) : 60
  }
  if (body.showExplanations !== undefined) {
    if (typeof body.showExplanations !== 'boolean') throw badRequest('Некорректное значение', { showExplanations: 'true или false' })
    data.showExplanations = body.showExplanations
  }
  return data
}

/** Вопрос: текст, минимум два непустых варианта, хотя бы один верный. Возвращает данные для БД. */
export function parseQuestion(body, { partial = false } = {}) {
  const fields = {}
  const text = optString(body, 'text', { max: 2000, label: 'Текст вопроса', required: !partial })
  if (text !== undefined) fields.text = text
  const explanation = optString(body, 'explanation', { max: 2000, label: 'Пояснение' })
  if (explanation !== undefined) fields.explanation = explanation || null
  const points = optInt(body, 'points', 1, 100, 'Баллы')
  if (points !== undefined) fields.points = points

  let options
  if (body.options !== undefined || !partial) {
    const list = body.options
    if (!Array.isArray(list) || list.length < 2) throw badRequest('Проверьте вопрос', { options: 'Нужно минимум два варианта ответа' })
    if (list.length > 10) throw badRequest('Проверьте вопрос', { options: 'Не более 10 вариантов' })
    options = list.map((o, index) => {
      const optText = typeof o?.text === 'string' ? o.text.trim() : ''
      if (!optText) throw badRequest('Проверьте вопрос', { options: 'Заполните или удалите пустые варианты' })
      if (optText.length > 500) throw badRequest('Проверьте вопрос', { options: 'Вариант не длиннее 500 символов' })
      return { text: optText, isCorrect: Boolean(o.correct ?? o.isCorrect), orderIndex: index + 1 }
    })
    const correct = options.filter((o) => o.isCorrect).length
    if (correct === 0) throw badRequest('Проверьте вопрос', { options: 'Отметьте хотя бы один верный ответ' })
    fields.questionType = correct > 1 ? 'multiple' : 'single'
  }
  return { fields, options }
}

// ------------------------------------------------------------------ чтение

export const questionDto = (q) => ({
  id: q.id,
  text: q.text,
  kind: q.questionType,
  points: q.points,
  explanation: q.explanation ?? '',
  options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.isCorrect })),
})

export const itemDto = {
  lesson: (l) => ({
    type: 'lesson',
    id: l.id,
    key: `lesson:${l.id}`,
    title: l.title,
    minutes: l.durationMin,
    content: l.content ?? '',
    videoUrl: publicVideoUrl(l),
    hasUploadedVideo: Boolean(l.videoUrl) && !isExternalVideoUrl(l.videoUrl),
    isBlocked: l.isBlocked,
  }),
  homework: (h) => ({
    type: 'homework', id: h.id, key: `homework:${h.id}`, title: h.title, description: h.description ?? '', due: h.deadline, max: h.maxScore,
    requirements: h.requirements, accept: h.accept.map((e) => `.${e}`), answerFormats: homeworkFormats(h),
  }),
  test: (t) => ({
    type: 'test', id: t.id, key: `test:${t.id}`, title: t.title, description: t.description ?? '', timeLimitMin: t.timeLimitMin,
    maxAttempts: t.maxAttempts, passingScore: t.passingScore, passScore: percentToPoints(t.passingScore, t.questions.length),
    showExplanations: t.showExplanations, questions: t.questions.map(questionDto),
  }),
}

/** Полное дерево курса для редактора: модули → элементы (с содержимым, вопросами и верными ответами). */
export async function loadEditorTree(prisma, courseId) {
  const modules = await prisma.courseModule.findMany({
    where: { courseId },
    orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
    include: {
      lessons: true,
      homeworks: true,
      tests: { include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } } },
    },
  })
  return modules.map((m, index) => ({
    id: m.id,
    number: index + 1,
    title: m.title,
    items: [
      ...m.lessons.map((l) => ({ ...itemDto.lesson(l), orderIndex: l.orderIndex, _t: 'lesson' })),
      ...m.homeworks.map((h) => ({ ...itemDto.homework(h), orderIndex: h.orderIndex })),
      ...m.tests.map((t) => ({ ...itemDto.test(t), orderIndex: t.orderIndex })),
    ]
      .sort(byOrder)
      .map(({ orderIndex, _t, ...item }) => ({ ...item, orderIndex })),
  }))
}

/** Что мешает публикации курса: понятные замечания (как publishIssues в интерфейсе). */
export function publishIssues(course, tree) {
  const issues = []
  if (!course.title || course.title.trim().length < 3) issues.push('Название — не короче 3 символов')
  if (!course.description || course.description.trim().length < 20) issues.push('Опишите курс подробнее — не короче 20 символов')
  const items = tree.flatMap((m) => m.items)
  if (!items.some((i) => i.type === 'lesson')) issues.push('Добавьте в курс хотя бы один урок')
  const label = { homework: 'ДЗ', test: 'Тест' }
  const today = moscowDateString()
  for (const item of items) {
    if (item.type === 'homework') {
      const dueRaw = item.due == null ? '' : String(item.due).trim()
      const dueDay = DATE_ONLY_RE.test(dueRaw)
        ? dueRaw
        : dueRaw
          ? moscowDateString(new Date(dueRaw))
          : ''
      if (!item.description.trim() || !dueDay) {
        issues.push(`${label.homework} «${item.title}»: заполните обязательные поля`)
      } else if (dueDay < today) {
        issues.push(`${label.homework} «${item.title}»: дедлайн не может быть в прошлом`)
      }
    }
    if (item.type === 'test' && item.questions.length === 0) issues.push(`${label.test} «${item.title}»: нет вопросов`)
  }
  return issues
}
