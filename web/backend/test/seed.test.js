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

  it('в каталоге курсы категории «Дизайн» ведёт Кантарович В. С. (черновик и заблокированный курсы скрыты)', async () => {
    const courses = (await ctx.client().get('/api/courses')).body.items
    const design = courses.filter((c) => c.category.name === 'Дизайн')
    const other = courses.filter((c) => c.category.name !== 'Дизайн')

    assert.deepEqual(design.map((c) => c.title).sort(), ['Основы UI-дизайна', 'Типографика и вёрстка', 'UX-исследования'].sort())
    // «Дизайн-системы и Figma» — черновик, «Композиция и цвет» — заблокирована администратором
    assert.ok(!courses.some((c) => ['Дизайн-системы и Figma', 'Композиция и цвет'].includes(c.title)))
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
    assert.equal((await ctx.client().get(`/api/courses?category=${designId}`)).body.items.length, 3)

    const ux = (await ctx.client().get('/api/courses?q=UX')).body.items[0]
    const detail = await ctx.client().get(`/api/courses/${ux.id}`)
    assert.equal(detail.status, 200)
    assert.ok(detail.body.course.lessons.length > 0)
    assert.ok(detail.body.course.tests.length > 0)
    assert.ok(detail.body.course.homeworks.length > 0)
    assert.equal((await ctx.client().get('/api/courses/99999')).status, 404)

    // Детали также по slug (лендинг / старые ссылки)
    const bySlug = await ctx.client().get('/api/courses/react')
    assert.equal(bySlug.status, 200)
    assert.equal(bySlug.body.course.slug, 'react')
    assert.equal(bySlug.body.course.title, 'Веб-разработка на React')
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

  it('Анна Гуща: курсы python, sql (завершён, сертификат), ux и заявка на algo; работы и попытки из моков', async () => {
    const enrollments = await ctx.prisma.enrollment.findMany({
      where: { student: { email: 'anna.guscha@mail.ru' } },
      include: { course: true, certificate: true },
    })
    const byCourse = Object.fromEntries(enrollments.map((e) => [e.course.slug, e]))
    assert.deepEqual(
      Object.fromEntries(Object.entries(byCourse).map(([slug, e]) => [slug, e.status])),
      { python: 'active', sql: 'completed', ux: 'active', algo: 'pending' },
    )
    assert.equal(byCourse.sql.certificate.number, 'LK-2026-00417')

    const annaSubs = await ctx.prisma.submission.findMany({
      where: { student: { email: 'anna.guscha@mail.ru' }, homework: { course: { slug: 'python' } } },
      orderBy: [{ homeworkId: 'asc' }, { attempt: 'asc' }],
    })
    // hw-1 принято (9), hw-2: попытка 1 на доработку (5), попытка 2 на проверке
    assert.deepEqual(annaSubs.map((s) => [s.attempt, s.status, s.grade]), [[1, 'graded', 9], [1, 'needs_revision', 5], [2, 'submitted', null]])

    // тест python «Коллекции»: 10 вопросов, попытка Анны — 5 верных, не зачтена
    const attempt = await ctx.prisma.testAttempt.findFirst({
      where: { student: { email: 'anna.guscha@mail.ru' }, test: { title: { contains: 'Коллекции' } } },
      include: { answers: true },
    })
    assert.equal(attempt.correctCount, 5)
    assert.equal(attempt.totalCount, 10)
    assert.equal(attempt.passed, false)
    assert.equal(attempt.answers.length, 10)
  })

  it('программа курса: модули, уроки, ДЗ и тесты из моков, заявки и уведомления преподавателя', async () => {
    const ux = await ctx.prisma.course.findUnique({
      where: { slug: 'ux' },
      include: { modules: { orderBy: { orderIndex: 'asc' } }, tests: { include: { questions: true } }, homeworks: true, _count: { select: { lessons: true } } },
    })
    assert.deepEqual(ux.modules.map((m) => m.title), ['Основы UX-исследований', 'Интервью с пользователями', 'Юзабилити-тестирование'])
    assert.equal(ux._count.lessons, 11)
    assert.equal(ux.homeworks.length, 2)
    assert.deepEqual(ux.tests.map((t) => t.questions.length).sort(), [3, 3, 4])
    // у вопроса с пояснением оно сохранено
    const withExplanation = await ctx.prisma.question.findFirst({ where: { text: 'Какой метод относится к качественным?' } })
    assert.match(withExplanation.explanation, /Интервью отвечает/)

    const pending = await ctx.prisma.enrollment.count({ where: { status: 'pending', course: { teacher: { email: 'viktoria.kantarovich@mail.ru' } } } })
    assert.equal(pending, 3)
    assert.equal(await ctx.prisma.notification.count({ where: { user: { email: 'viktoria.kantarovich@mail.ru' } } }), 3)
    // курс «Композиция и цвет» заблокирован, «Дизайн-системы и Figma» — черновик
    assert.equal((await ctx.prisma.course.findUnique({ where: { slug: 'color' } })).isBlocked, true)
    assert.equal((await ctx.prisma.course.findUnique({ where: { slug: 'figma' } })).status, 'draft')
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
