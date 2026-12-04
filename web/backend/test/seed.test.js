// Тест сида и публичного каталога: демо-данные доступны через API.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { isDemoAllowed, runSeed } from '../prisma/seed.js'
import * as D from '../prisma/seed-data.js'
import { startTestServer } from './helpers.js'

let ctx
const quiet = { log: () => {} }

before(async () => {
  ctx = await startTestServer()
  await ctx.resetDb()
  await runSeed(ctx.prisma, { ...quiet, demo: true, reset: true })
})
after(async () => {
  await ctx.resetDb()
  await ctx.stop()
})

describe('сид и каталог', () => {
  it('сид идемпотентен', async () => {
    const models = ['user', 'category', 'course', 'courseModule', 'lesson', 'homework', 'test', 'question', 'answerOption',
      'enrollment', 'lessonProgress', 'testAttempt', 'attemptAnswer', 'submission', 'attachment', 'certificate', 'notification']
    const count = () => Promise.all(models.map((m) => ctx.prisma[m].count()))
    const first = await count()
    await runSeed(ctx.prisma, { ...quiet, demo: true })
    assert.deepEqual(await count(), first)
  })

  it('создаёт 3 роли и категории (4 базовые + 2 из админки)', async () => {
    assert.equal(await ctx.prisma.role.count(), 3)
    const categories = await ctx.client().get('/api/categories')
    assert.deepEqual(
      categories.body.items.map((c) => c.name),
      ['Программирование', 'Аналитика', 'Дизайн', 'Языки', 'Менеджмент', 'Маркетинг'],
    )
  })

  it('в каталоге только сид-курсы; дизайн ведёт Кантарович', async () => {
    const courses = (await ctx.client().get('/api/courses')).body.items
    assert.equal(courses.length, D.COURSES.filter((c) => (c.status ?? 'published') === 'published' && !c.blocked).length)
    assert.equal(await ctx.prisma.course.count(), D.COURSES.length)

    const design = courses.filter((c) => c.category.name === 'Дизайн')
    assert.deepEqual(design.map((c) => c.title), ['UX/UI дизайн'])
    assert.ok(design.every((c) => c.teacher.name === 'Виктория Кантарович'))

    const outside = await ctx.prisma.course.count({
      where: { teacher: { email: 'viktoria.kantarovich@mail.ru' }, category: { name: { not: 'Дизайн' } } },
    })
    assert.equal(outside, 0)

    const slugs = new Set(courses.map((c) => c.slug))
    for (const old of ['python', 'sql', 'ux', 'algo', 'english', 'crypto', 'figma', 'color', 'typo', 'ui', 'pm', 'dataviz']) {
      assert.equal(slugs.has(old), false, `старый курс ${old} не должен быть в каталоге`)
    }
  })

  it('поддерживает поиск, фильтр по категории и детали курса', async () => {
    const found = await ctx.client().get('/api/courses?q=SQL')
    assert.ok(found.body.items.length >= 1)
    assert.ok(found.body.items.some((c) => c.slug.startsWith('mssql')))

    const cat = await ctx.client().get('/api/categories')
    const designId = cat.body.items.find((c) => c.name === 'Дизайн').id
    assert.equal((await ctx.client().get(`/api/courses?category=${designId}`)).body.items.length, 1)

    const ux = (await ctx.client().get('/api/courses?q=UX')).body.items[0]
    const detail = await ctx.client().get(`/api/courses/${ux.id}`)
    assert.equal(detail.status, 200)
    assert.ok(detail.body.course.lessons.length > 0)
    assert.ok(detail.body.course.tests.length > 0)
    assert.ok(detail.body.course.homeworks.length > 0)
    assert.equal((await ctx.client().get('/api/courses/99999')).status, 404)

    const bySlug = await ctx.client().get('/api/courses/react')
    assert.equal(bySlug.status, 200)
    assert.equal(bySlug.body.course.slug, 'react')
    assert.equal(bySlug.body.course.title, 'React: основы')
    assert.equal((await ctx.client().get('/api/courses/no-such-course')).status, 404)
  })

  it('демо-учётки (пароль «password») могут войти и имеют верные ФИО/роли', async () => {
    const accounts = [
      ['anna.guscha@mail.ru', 'student', 'active', 'Гуща', 'Анна', 'Юрьевна'],
      ['viktoria.kantarovich@mail.ru', 'teacher', 'active', 'Кантарович', 'Виктория', 'Сергеевна'],
      ['vladimir.smelov@mail.ru', 'admin', 'active', 'Смелов', 'Владимир', 'Владиславович'],
      ['sergey.gromov@mail.ru', 'teacher', 'pending', 'Громов', 'Сергей', 'Олегович'],
    ]
    for (const [email, role, status, lastName, firstName, middleName] of accounts) {
      const res = await ctx.client().post('/api/auth/login', { email, password: 'password' })
      assert.equal(res.status, 200, email)
      assert.deepEqual(
        [res.body.user.role, res.body.user.status, res.body.user.lastName, res.body.user.firstName, res.body.user.middleName],
        [role, status, lastName, firstName, middleName],
      )
    }
  })

  it('Анна Гуща: js, mssql (завершён, сертификат), ux-ui и заявка на nodejs', async () => {
    const enrollments = await ctx.prisma.enrollment.findMany({
      where: { student: { email: 'anna.guscha@mail.ru' } },
      include: { course: true, certificate: true },
    })
    const byCourse = Object.fromEntries(enrollments.map((e) => [e.course.slug, e]))
    assert.equal(byCourse.js?.status, 'active')
    assert.equal(byCourse.mssql?.status, 'completed')
    assert.equal(byCourse['ux-ui']?.status, 'active')
    assert.equal(byCourse.nodejs?.status, 'pending')
    assert.equal(byCourse.mssql.certificate.number, 'LK-2026-00417')

    const annaSubs = await ctx.prisma.submission.findMany({
      where: { student: { email: 'anna.guscha@mail.ru' }, homework: { course: { slug: 'js' } } },
      orderBy: [{ homeworkId: 'asc' }, { attempt: 'asc' }],
    })
    assert.deepEqual(annaSubs.map((s) => [s.attempt, s.status, s.grade]), [[1, 'graded', 9], [1, 'needs_revision', 5], [2, 'submitted', null]])

    const attempt = await ctx.prisma.testAttempt.findFirst({
      where: { student: { email: 'anna.guscha@mail.ru' }, test: { course: { slug: 'js' }, title: { contains: 'Итоговый' } } },
      include: { answers: true },
    })
    assert.ok(attempt)
    assert.equal(attempt.correctCount, 3)
    assert.equal(attempt.passed, false)
  })

  it('программа UX/UI и уведомления преподавателя; у каждого курса есть уроки, тест и ДЗ', async () => {
    const ux = await ctx.prisma.course.findUnique({
      where: { slug: 'ux-ui' },
      include: { modules: { orderBy: { orderIndex: 'asc' } }, tests: { include: { questions: true } }, homeworks: true, _count: { select: { lessons: true } } },
    })
    assert.deepEqual(ux.modules.map((m) => m.title), ['Основы UX/UI', 'Проектирование и визуал'])
    assert.equal(ux._count.lessons, 7)
    assert.equal(ux.homeworks.length, 2)
    assert.equal(ux.tests.length, 2)

    for (const c of D.COURSES) {
      const row = await ctx.prisma.course.findUnique({
        where: { slug: c.slug },
        include: { _count: { select: { lessons: true, homeworks: true, tests: true } } },
      })
      assert.ok(row._count.lessons >= 5, c.slug)
      assert.ok(row._count.homeworks >= 1, c.slug)
      assert.ok(row._count.tests >= 1, c.slug)
    }

    const pending = await ctx.prisma.enrollment.count({ where: { status: 'pending', course: { teacher: { email: 'viktoria.kantarovich@mail.ru' } } } })
    assert.equal(pending, 1)
    assert.equal(await ctx.prisma.notification.count({ where: { user: { email: 'viktoria.kantarovich@mail.ru' } } }), 2)
  })

  it('без демо-режима (production) создаются только роли и категории', async () => {
    await ctx.resetDb()
    await runSeed(ctx.prisma, { ...quiet, demo: false })
    assert.equal(await ctx.prisma.user.count(), 0)
    assert.equal(await ctx.prisma.course.count(), 0)
    assert.equal(await ctx.prisma.category.count(), 4)

    assert.equal(isDemoAllowed({ NODE_ENV: 'production' }), false)
    assert.equal(isDemoAllowed({ NODE_ENV: 'production', SEED_DEMO: 'true' }), true)
    assert.equal(isDemoAllowed({ NODE_ENV: 'development' }), true)
    await runSeed(ctx.prisma, { ...quiet, demo: true, reset: true })
  })

  it('схема: уникальность записи на курс и сертификата на запись', async () => {
    const enrollment = await ctx.prisma.enrollment.findFirst({ where: { certificate: { isNot: null } } })
    await assert.rejects(
      ctx.prisma.certificate.create({ data: { enrollmentId: enrollment.id, number: 'ES-2026-999999' } }),
      (err) => err.code === 'P2002',
    )
    await assert.rejects(
      ctx.prisma.enrollment.create({ data: { courseId: enrollment.courseId, studentId: enrollment.studentId } }),
      (err) => err.code === 'P2002',
    )
  })

  it('схема: email уникален без учёта регистра на уровне БД', async () => {
    const role = await ctx.prisma.role.findUnique({ where: { code: 'student' } })
    await assert.rejects(
      ctx.prisma.$executeRawUnsafe(
        `INSERT INTO users (role_id, email, password_hash, last_name, first_name, updated_at)
         VALUES (${role.id}, 'Anna.Guscha@mail.ru', 'x', 'A', 'B', now())`,
      ),
      /check|unique|duplicate|violates/i,
    )
  })
})
