// Тест сида и публичного каталога: демо-данные доступны через API.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { isDemoAllowed, runSeed } from '../prisma/seed.js'
import { startTestServer } from './helpers.js'

let ctx
const quiet = { log: () => {} }

before(async () => {
  ctx = await startTestServer()
  await ctx.resetDb()
  await runSeed(ctx.prisma, { ...quiet, demo: true })
})
after(async () => {
  await ctx.resetDb()
  await ctx.stop()
})

describe('сид и каталог', () => {
  it('сид идемпотентен', async () => {
    const count = () => Promise.all([ctx.prisma.user.count(), ctx.prisma.course.count(), ctx.prisma.lesson.count()])
    const first = await count()
    await runSeed(ctx.prisma, { ...quiet, demo: true })
    assert.deepEqual(await count(), first)
  })

  it('создаёт 3 роли и 4 категории', async () => {
    assert.equal(await ctx.prisma.role.count(), 3)
    const categories = await ctx.client().get('/api/categories')
    assert.deepEqual(
      categories.body.items.map((c) => c.name),
      ['Программирование', 'Аналитика', 'Дизайн', 'Языки'],
    )
  })

  it('все курсы категории «Дизайн» ведёт Кантарович В. С., остальные — другие преподаватели', async () => {
    const courses = (await ctx.client().get('/api/courses')).body.items
    const design = courses.filter((c) => c.category.name === 'Дизайн')
    const other = courses.filter((c) => c.category.name !== 'Дизайн')

    assert.deepEqual(design.map((c) => c.title).sort(), [
      'Дизайн-системы и Figma',
      'Композиция и цвет',
      'Мотион-дизайн',
      'Основы UI-дизайна',
      'Типографика и вёрстка',
      'UX-исследования',
    ].sort())
    assert.ok(design.every((c) => c.teacher.name === 'Виктория Кантарович'))
    assert.ok(other.length > 0 && other.every((c) => c.teacher.name !== 'Виктория Кантарович'))

    // и в БД: у Кантарович нет курсов вне дизайна
    const outside = await ctx.prisma.course.count({
      where: { teacher: { email: 'viktoria.kantarovich@mail.ru' }, category: { name: { not: 'Дизайн' } } },
    })
    assert.equal(outside, 0)
  })

  it('поддерживает поиск, фильтр по категории и детали курса', async () => {
    const found = await ctx.client().get('/api/courses?q=sql')
    assert.equal(found.body.items.length, 1)
    const cat = await ctx.client().get('/api/categories')
    const designId = cat.body.items.find((c) => c.name === 'Дизайн').id
    assert.equal((await ctx.client().get(`/api/courses?category=${designId}`)).body.items.length, 6)

    const ux = (await ctx.client().get('/api/courses?q=UX')).body.items[0]
    const detail = await ctx.client().get(`/api/courses/${ux.id}`)
    assert.equal(detail.status, 200)
    assert.ok(detail.body.course.lessons.length > 0)
    assert.ok(detail.body.course.tests.length > 0)
    assert.ok(detail.body.course.homeworks.length > 0)
    assert.equal((await ctx.client().get('/api/courses/99999')).status, 404)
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

  it('Анна Гуща записана на несколько курсов дизайна и имеет сертификат', async () => {
    const enrollments = await ctx.prisma.enrollment.findMany({
      where: { student: { email: 'anna.guscha@mail.ru' } },
      include: { course: { include: { category: true } }, certificate: true },
    })
    const design = enrollments.filter((e) => e.course.category.name === 'Дизайн')
    assert.ok(design.length >= 3)
    assert.ok(enrollments.some((e) => e.course.category.name !== 'Дизайн'))
    assert.ok(enrollments.some((e) => e.certificate))
    const submissions = await ctx.prisma.submission.count({ where: { student: { email: 'anna.guscha@mail.ru' } } })
    assert.ok(submissions >= 3)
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
    await runSeed(ctx.prisma, { ...quiet, demo: true }) // вернуть данные для следующих тестов файла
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
