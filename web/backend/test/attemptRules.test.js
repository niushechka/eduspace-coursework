// Правила учёта попыток тестов:
//  • попытка с нарушением правил (invalid) не учитывается нигде;
//  • попытка без нарушений, но ниже проходного балла, учитывается (в среднем, журнале, лимите), но не зачтена.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, enrollInDb, loginAs, startTestServer, takeTest } from './helpers.js'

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

/** Попытка с уходом со страницы и ответами `answers`. */
async function invalidAttempt(answers) {
  const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
  const id = start.body.attempt.id
  await client.post(`/api/attempts/${id}/violations`, { type: 'tab_hidden', at: new Date().toISOString() }, { token: student })
  const finish = await client.post(`/api/attempts/${id}/finish`, { answers }, { token: student })
  return { id, finish }
}

const gradebook = async () => (await client.get(`/api/teacher/gradebook?course=${f.course.id}`, { token: teacher })).body
const studentRow = (book) => book.rows.find((r) => r.email === 'student@test.ru')
const testInfo = async () => (await client.get(`/api/tests/${f.test.id}`, { token: student })).body
const courseView = async () => (await client.get(`/api/student/courses/${f.course.id}`, { token: student })).body

describe('попытка с нарушением правил — не учитывается нигде', () => {
  it('ответ студенту: «Не засчитан — нарушение правил», причина, нарушения, без вопросов/ответов и балла', async () => {
    const { id, finish } = await invalidAttempt(f.right)
    // после зачёта (новую попытку после него начать нельзя) разбор по недействительной попытке всё равно закрыт
    await takeTest(client, student, f.test.id, f.right)
    const afterPass = await client.get(`/api/attempts/${id}`, { token: student })
    assert.equal(afterPass.body.reviewAvailable, false)
    assert.deepEqual(afterPass.body.questions, [])
    assert.ok(!JSON.stringify(afterPass.body).includes('isCorrect'))
    const body = finish.body
    assert.equal(body.attempt.invalid, true)
    assert.equal(body.attempt.passed, false)
    assert.equal(body.attempt.counted, false)
    assert.equal(body.attempt.statusLabel, 'Не засчитан — нарушение правил')
    assert.equal(body.attempt.invalidReason, 'Нарушение правил: уход со страницы теста')
    assert.equal(body.attempt.score, null, 'балл недействительной попытки студенту не показывается')
    assert.equal(body.violations.length, 1)
    assert.equal(body.violations[0].type, 'tab_hidden')
    assert.equal(body.reviewAvailable, false)
    assert.deepEqual(body.questions, [], 'студенту не отдаём тексты вопросов и ответы')
    const raw = JSON.stringify(body)
    assert.ok(!raw.includes('isCorrect') && !raw.includes('explanation') && !raw.includes('Пояснение'), 'правильные ответы не отдаются')
  })

  it('журнал, средний балл, статистика и распределение: недействительная попытка с 100 % не влияет', async () => {
    await takeTest(client, student, f.test.id, [f.right[0]]) // 50 %, без нарушений
    await invalidAttempt(f.right) // 100 %, но нарушение

    const book = await gradebook()
    const row = studentRow(book)
    assert.equal(row.grades[`test:${f.test.id}`], 1, 'в журнале 1 из 2 по действительной попытке')
    assert.equal(row.avg, 5, 'средний балл по шкале 10: 1/2 → 5')
    assert.equal(row.gradedCount, 1)
    assert.equal(row.passed[`test:${f.test.id}`], false, 'зачёт по лучшей действительной попытке (50 % < 60 %)')

    const stats = book.testStats[`test:${f.test.id}`]
    assert.equal(stats.attempts, 1)
    assert.equal(stats.invalidAttempts, 1)
    assert.equal(stats.students, 1)
    assert.equal(stats.passed, 0)
    assert.equal(stats.failed, 1)
    assert.deepEqual(stats.distribution, [0, 0, 1, 0, 0], 'лучший балл 50 % попадает в корзину 41–60')

    const list = await client.get(`/api/teacher/courses/${f.course.id}/students`, { token: teacher })
    assert.equal(list.body.items[0].avg, 5)
  })

  it('только недействительная попытка: оценки нет, тест не пройден, прогресс и разблокировка не меняются', async () => {
    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: student })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: student })
    await invalidAttempt(f.right)

    const row = studentRow(await gradebook())
    assert.equal(row.grades[`test:${f.test.id}`], undefined)
    assert.equal(row.passed[`test:${f.test.id}`], undefined, 'без действительных попыток флага зачёта нет')
    assert.equal(row.avg, null)
    assert.equal(row.gradedCount, 0)
    assert.equal((await gradebook()).testStats[`test:${f.test.id}`].students, 0)

    const info = await testInfo()
    assert.equal(info.passed, false)
    assert.equal(info.best, null, 'лучший результат — только по действительным попыткам')

    const view = await courseView()
    const test = view.modules[0].items.find((i) => i.type === 'test')
    assert.equal(test.done, false)
    assert.equal(test.bestScore, null)
    assert.equal(view.modules[1].unlocked, false)
    assert.equal((await client.get(`/api/lessons/${f.l3.id}`, { token: student })).status, 403)
  })

  it('не тратит попытку: при maxAttempts = 2 после недействительной можно сделать ещё две', async () => {
    await invalidAttempt(f.right)
    let info = await testInfo()
    assert.equal(info.used, 0)
    assert.equal(info.left, 2)
    assert.equal(info.canStart, true)

    await takeTest(client, student, f.test.id, f.wrong)
    await takeTest(client, student, f.test.id, f.wrong)
    info = await testInfo()
    assert.equal(info.used, 2)
    assert.equal(info.left, 0)
    assert.equal(info.canStart, false)
    assert.equal((await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })).body.error.code, 'ATTEMPTS_EXHAUSTED')

    const item = (await courseView()).modules[0].items.find((i) => i.type === 'test')
    assert.equal(item.attemptsUsed, 2)
    assert.equal(item.attemptsLeft, 0)
    assert.equal(await ctx.prisma.testAttempt.count({ where: { invalid: true } }), 1)
  })

  it('после зачёта недействительная попытка не раскрывает ответы, но лучший результат берётся из действительных', async () => {
    const bad = await invalidAttempt(f.wrong)
    const ok = await takeTest(client, student, f.test.id, [f.right[0], { questionId: f.q2.id, optionIds: [f.q2.options[0].id, f.q2.options[1].id] }])
    assert.equal(ok.finish.body.attempt.passed, true)
    const review = await client.get(`/api/attempts/${bad.id}`, { token: student })
    assert.equal(review.body.reviewAvailable, false)
    assert.deepEqual(review.body.questions, [])
    assert.ok(!JSON.stringify(review.body).includes('isCorrect'))

    const info = await testInfo()
    assert.equal(info.best.id, ok.attemptId)
    assert.equal(info.best.score, 100)
  })

  it('преподаватель видит такую попытку в разборе студента с пометкой и нарушениями, но она не входит в расчёты', async () => {
    await takeTest(client, student, f.test.id, [f.right[0]])
    const bad = await invalidAttempt(f.right)

    const page = await client.get(`/api/teacher/students/${f.student.id}?course=${f.course.id}`, { token: teacher })
    assert.equal(page.status, 200)
    const course = page.body.courses[0]
    const test = course.tests.find((t) => t.id === f.test.id)
    assert.equal(test.attempts.length, 2)
    assert.equal(test.attemptsUsed, 1)
    const flagged = test.attempts.find((a) => a.id === bad.id)
    assert.equal(flagged.invalid, true)
    assert.equal(flagged.counted, false)
    assert.equal(flagged.score, 100, 'преподавателю показан реальный результат')
    assert.equal(flagged.statusLabel, 'Не засчитан — нарушение правил')
    assert.equal(flagged.violations.length, 1)
    assert.equal(course.grades[`test:${f.test.id}`].score, 1, 'в оценках — только действительная попытка')
    assert.equal(course.avg, 5)
  })

  it('copy_attempt сам по себе попытку недействительной не делает — она учитывается', async () => {
    const start = await client.post(`/api/tests/${f.test.id}/attempts`, {}, { token: student })
    const id = start.body.attempt.id
    await client.post(`/api/attempts/${id}/violations`, { type: 'copy_attempt' }, { token: student })
    const finish = await client.post(`/api/attempts/${id}/finish`, { answers: f.right }, { token: student })
    assert.equal(finish.body.attempt.invalid, false)
    assert.equal(finish.body.attempt.counted, true)
    assert.equal(finish.body.attempt.passed, true)
    assert.equal(studentRow(await gradebook()).grades[`test:${f.test.id}`], 2)
  })

  it('на панели студента недействительная попытка отмечена и без балла', async () => {
    await invalidAttempt(f.right)
    const dash = await client.get('/api/student/dashboard', { token: student })
    const grade = dash.body.recentGrades.find((g) => g.type === 'test')
    assert.equal(grade.status, 'invalid')
    assert.equal(grade.score, null)
  })
})

describe('попытка ниже проходного балла без нарушений — учитывается, но не зачтена', () => {
  it('статус «Не зачтено», тратит попытку, попадает в журнал и средний балл', async () => {
    const { finish } = await takeTest(client, student, f.test.id, [f.right[0]]) // 50 % < 60 %
    const attempt = finish.body.attempt
    assert.equal(attempt.passed, false)
    assert.equal(attempt.invalid, false)
    assert.equal(attempt.counted, true)
    assert.equal(attempt.statusLabel, 'Не зачтено')
    assert.equal(attempt.score, 50)
    assert.equal(finish.body.reviewAvailable, false)
    assert.ok(!JSON.stringify(finish.body).includes('isCorrect'), 'правильные ответы не показываются до зачтённой попытки')

    const info = await testInfo()
    assert.equal(info.used, 1)
    assert.equal(info.left, 1)
    assert.equal(info.best.score, 50, 'лучший результат — действительная незачтённая попытка')
    assert.equal(info.passed, false)

    const book = await gradebook()
    const row = studentRow(book)
    assert.equal(row.grades[`test:${f.test.id}`], 1)
    assert.equal(row.avg, 5)
    assert.equal(row.gradedCount, 1)

    const stats = book.testStats[`test:${f.test.id}`]
    assert.equal(stats.attempts, 1)
    assert.equal(stats.invalidAttempts, 0)
    assert.equal(stats.failed, 1)
    assert.equal(stats.passed, 0)
  })

  it('пройденным тест не считается: следующий модуль закрыт, сертификата нет, лучший балл считается', async () => {
    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: student })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: student })
    await takeTest(client, student, f.test.id, [f.right[0]])

    const view = await courseView()
    const test = view.modules[0].items.find((i) => i.type === 'test')
    assert.equal(test.done, false)
    assert.equal(test.passed, false)
    assert.equal(test.bestScore, 50)
    assert.equal(test.attemptsUsed, 1)
    assert.equal(view.modules[1].unlocked, false)
    assert.equal((await client.get(`/api/lessons/${f.l3.id}`, { token: student })).status, 403)
  })

  it('следующая попытка с зачётом открывает материал; в журнале — лучший результат', async () => {
    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: student })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: student })
    await takeTest(client, student, f.test.id, [f.right[0]])
    await takeTest(client, student, f.test.id, f.right)

    assert.equal((await courseView()).modules[1].unlocked, true)
    assert.equal(studentRow(await gradebook()).grades[`test:${f.test.id}`], 2)
    assert.equal(studentRow(await gradebook()).passed[`test:${f.test.id}`], true)
    const stats = (await gradebook()).testStats[`test:${f.test.id}`]
    assert.equal(stats.passed, 1)
    assert.equal(stats.attempts, 2)
    assert.deepEqual(stats.distribution, [0, 0, 0, 0, 1])
  })
})
