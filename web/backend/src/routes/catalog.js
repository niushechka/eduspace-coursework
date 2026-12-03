// Каталог курсов: категории, список с фильтрами и страница курса.
// Читать каталог можно без входа; записанному студенту в ответ добавляются уроки, ДЗ и тесты с прогрессом.
import { Router } from 'express'
import { badRequest, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { ACTIVE_ENROLLMENT, decorateForStudent, loadStructure, loadStudentState } from '../services/curriculum.js'
import { courseInclude, LEVELS, slugify, teacherName, toCourseDto } from '../services/dto.js'
import { fullName } from '../services/names.js'
import { parseLimit, parsePage } from '../services/pagination.js'

export const DURATIONS = {
  short: (hours) => hours <= 20,
  medium: (hours) => hours > 20 && hours <= 40,
  long: (hours) => hours > 40,
}
const SORTS = ['popular', 'title', 'hours']

/** Публичная часть курса: структура без содержимого (названия модулей и элементов). */
export const toOutline = (structure) =>
  structure.modules.map((m) => ({
    id: m.id,
    number: m.number,
    title: m.title,
    items: m.items.map((i) => ({ type: i.type, id: i.id, title: i.title })),
  }))

export function createCatalogRouter({ prisma, authenticate }) {
  const router = Router()

  // Необязательная авторизация: невалидный или отсутствующий токен = гость
  const optionalAuth = async (req, res, next) => {
    if (!req.get('authorization')) return next()
    try {
      await authenticate(req, res, () => {})
    } catch {
      req.user = undefined
    }
    next()
  }

  router.get('/categories', async (_req, res) => {
    const items = await prisma.category.findMany({
      orderBy: { id: 'asc' },
      include: { _count: { select: { courses: { where: { isBlocked: false, status: 'published' } } } } },
    })
    res.json({
      items: items.map((c) => ({
        id: c.id,
        name: c.name,
        slug: slugify(c.name),
        description: c.description,
        coursesCount: c._count.courses,
      })),
    })
  })

  // GET /api/teachers — публичный список одобренных преподавателей с опубликованными курсами
  router.get('/teachers', async (_req, res) => {
    const teachers = await prisma.user.findMany({
      where: {
        isBlocked: false,
        teacherApproved: true,
        role: { code: 'teacher' },
        taughtCourses: { some: { isBlocked: false, status: 'published' } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        middleName: true,
        avatar: true,
        taughtCourses: {
          where: { isBlocked: false, status: 'published' },
          orderBy: { title: 'asc' },
          select: {
            id: true,
            title: true,
            category: { select: { id: true, name: true } },
          },
        },
      },
    })

    res.json({
      items: teachers.map((t) => {
        const subjects = [...new Set(t.taughtCourses.map((c) => c.category.name))]
        const title = subjects.length ? `Преподаватель — ${subjects.join(', ')}` : 'Преподаватель'
        const bio = subjects.length
          ? `Ведёт открытые курсы в направлениях: ${subjects.join(', ')}.`
          : 'Автор курсов на платформе EduSpace.'
        return {
          id: t.id,
          name: teacherName(t),
          fullName: fullName(t),
          avatarUrl: t.avatar ?? null,
          title,
          bio,
          subjects,
          coursesCount: t.taughtCourses.length,
          courses: t.taughtCourses.map((c) => ({
            id: c.id,
            title: c.title,
            category: c.category.name,
          })),
        }
      }),
    })
  })

  // GET /api/courses?q=&category=<id>&level=&duration=short|medium|long&sort=popular|title|hours&page=&perPage=
  router.get('/courses', async (req, res) => {
    const { q, category, level, duration, sort = 'popular' } = req.query
    const where = { isBlocked: false, status: 'published' }

    if (category !== undefined) {
      const categoryId = toId(category)
      if (!categoryId) throw badRequest('Некорректная категория')
      where.categoryId = categoryId
    }
    if (level !== undefined) {
      if (!LEVELS.includes(level)) throw badRequest('Некорректный уровень', { level: `Допустимо: ${LEVELS.join(', ')}` })
      where.level = level
    }
    if (duration !== undefined && !DURATIONS[duration]) {
      throw badRequest('Некорректная длительность', { duration: 'Допустимо: short, medium, long' })
    }
    if (!SORTS.includes(sort)) throw badRequest('Некорректная сортировка', { sort: `Допустимо: ${SORTS.join(', ')}` })
    if (typeof q === 'string' && q.trim()) {
      const term = q.trim()
      const contains = { contains: term, mode: 'insensitive' }
      const tokens = term.split(/\s+/).filter(Boolean)
      const teacherNameMatch = (token) => ({
        OR: [
          { firstName: { contains: token, mode: 'insensitive' } },
          { lastName: { contains: token, mode: 'insensitive' } },
          { middleName: { contains: token, mode: 'insensitive' } },
        ],
      })
      // q ищет по названию/описанию курса и по ФИО преподавателя (фамилия, имя, отчество; несколько слов — все должны совпасть)
      where.OR = [
        { title: contains },
        { description: contains },
        { teacher: { AND: tokens.map(teacherNameMatch) } },
      ]
    }
    const page = parsePage(req.query)
    const perPage = parseLimit(req.query, { fallback: 50, max: 100, key: 'perPage' })

    // Курсов немного, поэтому фильтр по длительности и сортировка по популярности — в памяти
    let courses = (await prisma.course.findMany({ where, orderBy: { id: 'asc' }, include: courseInclude })).map(toCourseDto)
    if (duration) courses = courses.filter((c) => DURATIONS[duration](c.hours))
    if (sort === 'popular') courses.sort((a, b) => b.studentsCount - a.studentsCount || a.id - b.id)
    if (sort === 'title') courses.sort((a, b) => a.title.localeCompare(b.title, 'ru'))
    if (sort === 'hours') courses.sort((a, b) => a.hours - b.hours || a.id - b.id)

    const total = courses.length
    res.json({
      items: courses.slice((page - 1) * perPage, page * perPage),
      total,
      page,
      perPage,
      pages: Math.max(1, Math.ceil(total / perPage)),
    })
  })

  router.get('/courses/:id', optionalAuth, async (req, res) => {
    // Параметр — числовой id или стабильный slug (лендинг/старые ссылки)
    const key = String(req.params.id ?? '').trim()
    const numericId = toId(key)
    if (!numericId && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(key)) throw notFound('Курс не найден')
    const course = await prisma.course.findFirst({
      where: {
        ...(numericId ? { id: numericId } : { slug: key }),
        isBlocked: false,
        status: 'published',
      },
      include: {
        ...courseInclude,
        lessons: {
          where: { isBlocked: false },
          orderBy: { orderIndex: 'asc' },
          select: { id: true, title: true, orderIndex: true, durationMin: true },
        },
        tests: { orderBy: { orderIndex: 'asc' }, select: { id: true, title: true, timeLimitMin: true, maxAttempts: true } },
        homeworks: { orderBy: { orderIndex: 'asc' }, select: { id: true, title: true, deadline: true, maxScore: true } },
      },
    })
    if (!course) throw notFound('Курс не найден')

    const id = course.id
    const body = { ...toCourseDto(course), lessons: course.lessons, tests: course.tests, homeworks: course.homeworks }
    const structure = await loadStructure(prisma, id)
    body.modules = toOutline(structure)

    // Записанному студенту — программа с прогрессом и блокировками
    if (req.user?.role === 'student') {
      const enrollment = await prisma.enrollment.findUnique({
        where: { courseId_studentId: { courseId: id, studentId: req.user.id } },
      })
      if (enrollment) {
        body.enrollment = { id: enrollment.id, status: enrollment.status, enrolled: ACTIVE_ENROLLMENT.includes(enrollment.status) }
        if (body.enrollment.enrolled) {
          const state = await loadStudentState(prisma, req.user.id, id)
          body.student = decorateForStudent(structure, state)
        }
      }
    }
    res.json({ course: body })
  })

  return router
}
