// Попытки тестов: лимит попыток, проверка и подсчёт на сервере, зачёт, нарушения, утечка правильных ответов.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, createUserInDb, enrollInDb, loginAs, startTestServer, takeTest } from './helpers.js'

let ctx
let f
let client
let student
let teacher

before(async () => {
  ctx = await startTestServer()
})
after(async () => {
  await ctx.resetDb()
  await ctx.stop()
})
beforeEach(async () => {
  await ctx.resetDb()
  f = await createFixture(ctx.prisma)
  await enrollInDb(ctx.prisma, f.course.id, f.student.id)
  client = ctx.client()
  student = await loginAs(client, 'student@test.ru')
  teacher = await loginAs(client, 'teacher@test.ru')
})

const attemptsOf = () => ctx.prisma.testAttempt.findMany({ orderBy: { id: 'asc' } })

describe('начало попытки и лимит', () => {
  it('начинает попытку без правильных ответов в теле; незавершённая попытка продолжается, а не дублируется', async () => {
    const res = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(res.status, 201)
    assert.equal(res.body.attempt.n, 1)
    assert.equal(res.body.questions.length, 2)
    const raw = JSON.stringify(res.body)
    assert.ok(!raw.includes('isCorrect') && !raw.includes('explanation') && !raw.includes('Пояснение'), 'в ответе нет подсказок')
    assert.ok(res.body.attempt.expiresAt)

    const resumed = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(resumed.status, 200)
    assert.equal(resumed.body.resumed, true)
    assert.equal(resumed.body.attempt.id, res.body.attempt.id)
    assert.equal(await ctx.prisma.testAttempt.count(), 1)
  })

  it('maxAttempts: после исчерпания попыток — 409 ATTEMPTS_EXHAUSTED', async () => {
    assert.equal((await takeTest(client, student, f.test.id, f.wrong)).finish.status, 200)
    assert.equal((await takeTest(client, student, f.test.id, f.wrong)).finish.status, 200)
    const third = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(third.status, 409)
    assert.equal(third.body.error.code, 'ATTEMPTS_EXHAUSTED')

    const info = await client.get(`/api/tests/${f.test.id}`, { token: student })
    assert.equal(info.body.used, 2)
    assert.equal(info.body.left, 0)
    assert.equal(info.body.canStart, false)
  })

  it('зачтённый тест нельзя пройти заново: 409 TEST_ALREADY_PASSED, canStart = false, попытки не создаются', async () => {
    assert.equal((await takeTest(client, student, f.test.id, f.right)).finish.body.attempt.passed, true)
    const again = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(again.status, 409)
    assert.equal(again.body.error.code, 'TEST_ALREADY_PASSED')
    assert.equal(await ctx.prisma.testAttempt.count(), 1)

    const info = await client.get(`/api/tests/${f.test.id}`, { token: student })
    assert.equal(info.body.passed, true)
    assert.equal(info.body.canStart, false)
  })

  it('не зачтённый тест можно пройти ещё раз в пределах лимита', async () => {
    assert.equal((await takeTest(client, student, f.test.id, f.wrong)).finish.body.attempt.passed, false)
    const info = await client.get(`/api/tests/${f.test.id}`, { token: student })
    assert.equal(info.body.canStart, true)
    const second = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(second.status, 201)
    assert.equal(second.body.attempt.n, 2)
  })

  it('недействительная попытка (нарушение правил) не блокирует новую, даже при 100 %', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    await client.post(`/api/attempts/${start.body.attempt.id}/violations`, { type: 'tab_hidden' }, { token: student })
    const finish = await client.post(`/api/attempts/${start.body.attempt.id}/finish`, { answers: f.right }, { token: student })
    assert.equal(finish.body.attempt.passed, false)
    assert.equal(finish.body.attempt.invalid, true)

    const info = await client.get(`/api/tests/${f.test.id}`, { token: student })
    assert.equal(info.body.canStart, true)
    const retake = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    assert.equal(retake.status, 201)
    assert.equal(retake.body.attempt.n, 2)
  })

  it('тест без вопросов и закрытый модуль недоступны', async () => {
    const empty = await ctx.prisma.test.create({ data: { courseId: f.course.id, moduleId: f.m1.id, title: 'Пустой', orderIndex: 9 } })
    assert.equal((await client.post(`/api/tests/${empty.id}/attempts`, {}, { token: student })).body.error.code, 'NO_QUESTIONS')

    const lateTest = await ctx.prisma.test.create({
      data: { courseId: f.course.id, moduleId: f.m2.id, title: 'Во втором модуле', orderIndex: 5, questions: { create: [{ text: 'Q', orderIndex: 1, options: { create: [{ text: 'a', isCorrect: true }] } }] } },
    })
    const locked = await client.post(`/api/tests/${lateTest.id}/attempts`, {}, { token: student })
    assert.equal(locked.status, 403)
    assert.equal(locked.body.error.code, 'MODULE_LOCKED')
  })
})

describe('проверка ответов и зачёт', () => {
  it('все верные: 100 %, passed, ответ содержит разбор с пояснениями', async () => {
    const { finish } = await takeTest(client, student, f.test.id, f.right)
    assert.equal(finish.status, 200)
    assert.equal(finish.body.attempt.score, 100)
    assert.equal(finish.body.attempt.correct, 2)
    assert.equal(finish.body.attempt.passed, true)
    assert.equal(finish.body.reviewAvailable, true)
    const q1 = finish.body.questions[0]
    assert.equal(q1.correct, true)
    assert.equal(q1.explanation, 'Пояснение к первому вопросу')
    assert.equal(q1.options.find((o) => o.text === 'Верный').isCorrect, true)
  })

  it('частично верный multiple не засчитывается; 50 % ниже порога 60 — не зачтено, правильные ответы не отдаются', async () => {
    const answers = [
      f.right[0],
      { questionId: f.q2.id, optionIds: [f.q2.options[0].id] }, // выбран только один из двух верных
    ]
    const { finish } = await takeTest(client, student, f.test.id, answers)
    assert.equal(finish.body.attempt.score, 50)
    assert.equal(finish.body.attempt.correct, 1)
    assert.equal(finish.body.attempt.passed, false)
    assert.equal(finish.body.reviewAvailable, false)
    const raw = JSON.stringify(finish.body)
    assert.ok(!raw.includes('isCorrect') && !raw.includes('explanation') && !raw.includes('Пояснение'), 'незачтённая попытка не раскрывает ответы')
    // отметки о том, какие ответы выбрал сам студент, есть
    assert.equal(finish.body.questions[0].options[0].selected, true)
    assert.equal(finish.body.questions[0].correct, undefined)

    const again = await client.get(`/api/attempts/${finish.body.attempt.id}`, { token: student })
    assert.ok(!JSON.stringify(again.body).includes('isCorrect'))
  })

  it('порог проходного балла включительно: 50 % при passingScore = 50 — зачёт', async () => {
    await ctx.prisma.test.update({ where: { id: f.test.id }, data: { passingScore: 50 } })
    const { finish } = await takeTest(client, student, f.test.id, [f.right[0]])
    assert.equal(finish.body.attempt.score, 50)
    assert.equal(finish.body.attempt.passed, true)
  })

  it('после зачёта студент видит разбор и своих прошлых неудачных попыток, а при провале повторной попытки ничего лишнего не теряется', async () => {
    const failed = await takeTest(client, student, f.test.id, f.wrong)
    assert.equal(failed.finish.body.reviewAvailable, false)
    await takeTest(client, student, f.test.id, f.right)
    const review = await client.get(`/api/attempts/${failed.attemptId}`, { token: student })
    assert.equal(review.body.reviewAvailable, true)
    assert.equal(review.body.questions[0].correct, false)
    assert.ok(review.body.questions[0].explanation)
  })

  it('валидация ответов: чужой вопрос, чужой вариант и два варианта в single', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    const post = (answers) => client.post(`/api/attempts/${id}/answers`, { answers }, { token: student })
    assert.equal((await post([{ questionId: 999999, optionIds: [1] }])).status, 400)
    assert.equal((await post([{ questionId: f.q1.id, optionIds: [f.q2.options[0].id] }])).status, 400)
    assert.equal((await post([{ questionId: f.q1.id, optionIds: f.q1.options.map((o) => o.id) }])).status, 400)
    assert.equal((await post([])).status, 400)
    // повторный ответ на вопрос заменяет прежний
    await post([{ questionId: f.q1.id, optionIds: [f.q1.options[1].id] }])
    await post([{ questionId: f.q1.id, optionIds: [f.q1.options[0].id] }])
    assert.equal(await ctx.prisma.attemptAnswer.count({ where: { attemptId: id } }), 1)
  })

  it('завершённую попытку нельзя менять; finish идемпотентен и принимает ответы в теле', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    const finish = await client.post(`/api/attempts/${id}/finish`, { answers: f.right }, { token: student })
    assert.equal(finish.body.attempt.score, 100)
    const second = await client.post(`/api/attempts/${id}/finish`, { answers: f.wrong }, { token: student })
    assert.equal(second.body.attempt.score, 100, 'повторный finish не пересчитывает результат')
    const late = await client.post(`/api/attempts/${id}/answers`, { answers: f.wrong }, { token: student })
    assert.equal(late.status, 409)
    assert.equal(late.body.error.code, 'ATTEMPT_CLOSED')
  })

  it('время вышло: ответы не принимаются, попытка закрывается как timed_out', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    await ctx.prisma.testAttempt.update({ where: { id }, data: { startedAt: new Date(Date.now() - 25 * 60_000) } })
    const late = await client.post(`/api/attempts/${id}/answers`, { answers: f.right }, { token: student })
    assert.equal(late.status, 409)
    const [attempt] = await attemptsOf()
    assert.equal(attempt.status, 'timed_out')
    assert.equal(attempt.score, 0)
    assert.equal(attempt.passed, false)

    // новая попытка по-прежнему возможна (использована 1 из 2)
    assert.equal((await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })).status, 201)
  })
})

describe('нарушения при прохождении', () => {
  const violation = (id, body) => client.post(`/api/attempts/${id}/violations`, body, { token: student })

  it('уход со страницы делает попытку недействительной: даже при 100 % — не засчитана, модуль не открывается', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    const res = await violation(id, { type: 'tab_hidden', at: new Date().toISOString(), atQuestionIndex: 1 })
    assert.equal(res.status, 201)
    assert.equal(res.body.violation.invalid, true)
    assert.equal(res.body.attemptInvalid, true)

    const finish = await client.post(`/api/attempts/${id}/finish`, { answers: f.right }, { token: student })
    assert.equal(finish.body.attempt.score, null, 'балл недействительной попытки студенту не показывается')
    assert.equal(finish.body.attempt.passed, false)
    assert.equal(finish.body.attempt.invalid, true)
    assert.equal(finish.body.attempt.statusLabel, 'Не засчитан — нарушение правил')
    assert.equal(finish.body.attempt.invalidReason, 'Нарушение правил: уход со страницы теста')

    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: student })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: student })
    assert.equal((await client.get(`/api/lessons/${f.l3.id}`, { token: student })).status, 403, 'тест не засчитан — модуль закрыт')
    // попытка с нарушением правил лимит не тратит
    assert.equal((await client.get(`/api/tests/${f.test.id}`, { token: student })).body.left, 2)
  })

  it('попытка копирования и потеря фокуса: copy_attempt — только предупреждение, tab_switch = tab_hidden', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    const copy = await violation(id, { type: 'copy_attempt' })
    assert.equal(copy.body.violation.invalid, false)
    assert.equal(copy.body.attemptInvalid, false)
    assert.equal((await violation(id, { type: 'bogus' })).status, 400)
    assert.equal((await violation(id, { type: 'window_blur', at: 'не дата' })).status, 400)

    const alias = await violation(id, { type: 'tab_switch' })
    assert.equal(alias.body.violation.type, 'tab_hidden')
    assert.equal(alias.body.attemptInvalid, true)
  })

  it('повтор того же события дополняет длительность отсутствия, а не создаёт дубль', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    const at = new Date().toISOString()
    await violation(id, { type: 'window_blur', at })
    const update = await violation(id, { type: 'window_blur', at, durationAwayMs: 4500 })
    assert.equal(update.status, 200)
    assert.equal(update.body.violation.durationAwayMs, 4500)
    assert.equal(await ctx.prisma.testViolation.count(), 1)
  })

  it('преподаватель получает уведомление «Нарушение на тесте: ФИО — тест», видит нарушения и верные ответы; студент — нет', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    await violation(id, { type: 'tab_hidden' })
    await violation(id, { type: 'copy_attempt', at: new Date(Date.now() - 1000).toISOString() })
    await client.post(`/api/attempts/${id}/finish`, { answers: f.wrong }, { token: student })

    const notes = await client.get('/api/teacher/notifications?kind=violation', { token: teacher })
    assert.equal(notes.body.items.length, 1, 'одно уведомление на попытку')
    assert.equal(notes.body.items[0].title, 'Нарушение на тесте: Тестов Тест — Тест 1')

    const list = await client.get(`/api/teacher/violations?course=${f.course.id}`, { token: teacher })
    assert.equal(list.body.items.length, 2)
    assert.deepEqual(list.body.items.map((v) => v.type).sort(), ['copy_attempt', 'tab_hidden'])
    assert.equal(list.body.items[0].testTitle, 'Тест 1')

    const view = await client.get(`/api/attempts/${id}`, { token: teacher })
    assert.equal(view.status, 200)
    assert.equal(view.body.questions[0].options[0].isCorrect, true)
    assert.equal(view.body.questions[0].explanation, 'Пояснение к первому вопросу')
    assert.equal(view.body.violations.length, 2)

    const own = await client.get(`/api/attempts/${id}`, { token: student })
    assert.equal(own.body.reviewAvailable, false)
    assert.deepEqual(own.body.questions, [], 'недействительная попытка: студенту вопросы не отдаём')
    assert.ok(!JSON.stringify(own.body).includes('Пояснение'))
  })

  it('нарушение в завершённой попытке (новое событие) не записывается', async () => {
    const { attemptId } = await takeTest(client, student, f.test.id, f.right)
    const res = await violation(attemptId, { type: 'tab_hidden' })
    assert.equal(res.status, 409)
    assert.equal(await ctx.prisma.testViolation.count(), 0)
  })
})

describe('чужие попытки', () => {
  it('другой студент не видит и не меняет чужую попытку; преподаватель чужого курса — тоже', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id

    await createUserInDb(ctx.prisma, { role: 'student', email: 'peer@test.ru' })
    const peer = await loginAs(client, 'peer@test.ru')
    await enrollInDb(ctx.prisma, f.course.id, (await ctx.prisma.user.findUnique({ where: { email: 'peer@test.ru' } })).id)
    assert.equal((await client.get(`/api/attempts/${id}`, { token: peer })).status, 404)
    assert.equal((await client.post(`/api/attempts/${id}/answers`, { answers: f.right }, { token: peer })).status, 404)
    assert.equal((await client.post(`/api/attempts/${id}/finish`, {}, { token: peer })).status, 404)
    assert.equal((await client.post(`/api/attempts/${id}/violations`, { type: 'tab_hidden' }, { token: peer })).status, 404)

    await createUserInDb(ctx.prisma, { role: 'teacher', email: 'teacher2@test.ru', teacherApproved: true })
    const other = await loginAs(client, 'teacher2@test.ru')
    assert.equal((await client.get(`/api/attempts/${id}`, { token: other })).status, 404)
    assert.equal((await client.get(`/api/tests/${f.test.id}`, { token: other })).status, 404)
  })
})
