// Публичный список преподавателей: GET /api/teachers
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, createUserInDb, startTestServer } from './helpers.js'

let ctx

before(async () => {
  ctx = await startTestServer()
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

describe('GET /api/teachers', () => {
  it('отдаёт одобренных преподавателей с опубликованными курсами без email', async () => {
    const { teacher, category } = await createFixture(ctx.prisma)

    // черновик и неодобренный преподаватель не должны попасть в список
    const pending = await createUserInDb(ctx.prisma, {
      role: 'teacher',
      email: 'pending@test.ru',
      teacherApproved: false,
    })
    await ctx.prisma.course.create({
      data: {
        title: 'Черновик pending',
        categoryId: category.id,
        teacherId: pending.id,
        status: 'published',
        level: 'Начальный',
        durationHours: 10,
      },
    })
    await ctx.prisma.course.create({
      data: {
        title: 'Черновик approved',
        categoryId: category.id,
        teacherId: teacher.id,
        status: 'draft',
        level: 'Начальный',
        durationHours: 8,
      },
    })

    const res = await ctx.client().get('/api/teachers')
    assert.equal(res.status, 200)
    assert.equal(res.body.items.length, 1)
    const item = res.body.items[0]
    assert.equal(item.id, teacher.id)
    assert.equal(item.name, 'Тест Тестов')
    assert.equal(item.fullName, 'Тестов Тест')
    assert.ok(Array.isArray(item.subjects))
    assert.ok(item.subjects.includes('Тестовая категория'))
    assert.equal(item.coursesCount, 1)
    assert.equal(item.courses[0].title, 'Тестовый курс')
    assert.equal(item.email, undefined)
    assert.ok(!('passwordHash' in item))
  })

  it('пустой список, если опубликованных курсов нет', async () => {
    await createUserInDb(ctx.prisma, {
      role: 'teacher',
      email: 'alone@test.ru',
      teacherApproved: true,
    })
    const res = await ctx.client().get('/api/teachers')
    assert.equal(res.status, 200)
    assert.deepEqual(res.body.items, [])
  })
})
