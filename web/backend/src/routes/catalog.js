// Публичный каталог (только чтение) — чтобы фронтенду было что показывать до реализации остального API.
import { Router } from 'express'
import { badRequest, notFound } from '../errors.js'
import { toId } from '../validation.js'

const teacherName = (t) => [t.firstName, t.lastName].join(' ')

function toCourseDto(course) {
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    category: { id: course.category.id, name: course.category.name },
    teacher: { id: course.teacher.id, name: teacherName(course.teacher) },
    lessonsCount: course._count.lessons,
    studentsCount: course._count.enrollments,
  }
}

export function createCatalogRouter({ prisma }) {
  const router = Router()

  router.get('/categories', async (_req, res) => {
    const items = await prisma.category.findMany({
      orderBy: { id: 'asc' },
      include: { _count: { select: { courses: { where: { isBlocked: false } } } } },
    })
    res.json({
      items: items.map((c) => ({ id: c.id, name: c.name, description: c.description, coursesCount: c._count.courses })),
    })
  })

  // GET /api/courses?category=<id>&q=<строка>
  router.get('/courses', async (req, res) => {
    const where = { isBlocked: false }
    if (req.query.category !== undefined) {
      const categoryId = toId(req.query.category)
      if (!categoryId) throw badRequest('Некорректная категория')
      where.categoryId = categoryId
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      where.title = { contains: req.query.q.trim(), mode: 'insensitive' }
    }
    const courses = await prisma.course.findMany({
      where,
      orderBy: { id: 'asc' },
      include: {
        category: true,
        teacher: true,
        _count: { select: { lessons: true, enrollments: { where: { status: { in: ['active', 'completed'] } } } } },
      },
    })
    res.json({ items: courses.map(toCourseDto) })
  })

  router.get('/courses/:id', async (req, res) => {
    const id = toId(req.params.id)
    if (!id) throw notFound('Курс не найден')
    const course = await prisma.course.findFirst({
      where: { id, isBlocked: false },
      include: {
        category: true,
        teacher: true,
        lessons: { where: { isBlocked: false }, orderBy: { orderIndex: 'asc' }, select: { id: true, title: true, orderIndex: true } },
        tests: { orderBy: { orderIndex: 'asc' }, select: { id: true, title: true, timeLimitMin: true, maxAttempts: true } },
        homeworks: { orderBy: { orderIndex: 'asc' }, select: { id: true, title: true, deadline: true, maxScore: true } },
        _count: { select: { lessons: true, enrollments: { where: { status: { in: ['active', 'completed'] } } } } },
      },
    })
    if (!course) throw notFound('Курс не найден')
    res.json({
      course: { ...toCourseDto(course), lessons: course.lessons, tests: course.tests, homeworks: course.homeworks },
    })
  })

  return router
}
