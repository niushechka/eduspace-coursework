// Запись на курс, прогресс по урокам, блокировки модулей и правило отмены «пройден».
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, enrollInDb, loginAs, startTestServer, takeTest } from './helpers.js'

let ctx
let f
let client
let studentToken
let teacherToken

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
  client = ctx.client()
  studentToken = await loginAs(client, 'student@test.ru')
  teacherToken = await loginAs(client, 'teacher@test.ru')
})

describe('запись на курс', () => {
  it('студент подаёт заявку (pending), преподаватель получает уведомление и одобряет', async () => {
    const res = await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    assert.equal(res.status, 201)
    assert.equal(res.body.enrollment.status, 'pending')
    assert.equal(res.body.enrollment.uiStatus, 'pending')

    const notes = await client.get('/api/teacher/notifications', { token: teacherToken })
    assert.equal(notes.body.unread, 1)
    assert.match(notes.body.items[0].title, /Новая заявка на курс «Тестовый курс»: Тестов Тест/)

    const requests = await client.get(`/api/teacher/courses/${f.course.id}/students`, { token: teacherToken })
    assert.equal(requests.body.requests.length, 1)
    const reqItem = requests.body.requests[0]
    // id заявки = enrollment.id (не studentId): иначе UI шлёт чужой id → INVALID_TRANSITION
    assert.equal(reqItem.id, res.body.enrollment.id)
    assert.equal(reqItem.enrollmentId, res.body.enrollment.id)
    assert.equal(reqItem.studentId, res.body.enrollment.studentId)

    const allRequests = await client.get('/api/teacher/requests', { token: teacherToken })
    const listed = allRequests.body.items.find((item) => item.enrollmentId === res.body.enrollment.id)
    assert.ok(listed)
    assert.equal(listed.id, res.body.enrollment.id)

    const approve = await client.patch(`/api/teacher/enrollments/${reqItem.id}`, { status: 'active' }, { token: teacherToken })
    assert.equal(approve.body.enrollment.status, 'active')

    // студент видит курс и уведомление об одобрении
    const course = await client.get(`/api/courses/${f.course.id}`, { token: studentToken })
    assert.equal(course.body.course.enrollment.enrolled, true)
    assert.ok(course.body.course.student.modules.length === 2)
    const mine = await client.get('/api/notifications', { token: studentToken })
    assert.match(mine.body.items[0].title, /Заявка на курс одобрена/)
  })

  it('повторная заявка и запись на уже доступный курс — 409; курс-черновик и чужая роль — недоступны', async () => {
    assert.equal((await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })).status, 201)
    const again = await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    assert.equal(again.status, 409)
    assert.equal(again.body.error.code, 'ALREADY_REQUESTED')

    await ctx.prisma.enrollment.updateMany({ data: { status: 'active' } })
    assert.equal((await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })).body.error.code, 'ALREADY_ENROLLED')

    await ctx.prisma.course.update({ where: { id: f.course.id }, data: { status: 'draft' } })
    const other = await createFixtureStudent('other@test.ru')
    assert.equal((await client.post('/api/enrollments', { courseId: f.course.id }, { token: other })).status, 404)

    // преподаватель и гость не могут записываться
    assert.equal((await client.post('/api/enrollments', { courseId: f.course.id }, { token: teacherToken })).status, 403)
    assert.equal((await client.post('/api/enrollments', { courseId: f.course.id })).status, 401)
    assert.equal((await client.post('/api/enrollments', {}, { token: studentToken })).status, 400)
  })

  it('отмена записи: DELETE переводит в cancelled, потом можно подать заявку заново; исключённому нельзя', async () => {
    await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    const cancel = await client.delete(`/api/enrollments/${f.course.id}`, { token: studentToken })
    assert.equal(cancel.status, 200)
    assert.equal(cancel.body.enrollment.status, 'cancelled')
    assert.equal((await client.delete(`/api/enrollments/${f.course.id}`, { token: studentToken })).status, 404)

    // имитируем «залипшую» дату первой заявки (как после сида / старой отмены)
    await ctx.prisma.enrollment.update({
      where: { id: cancel.body.enrollment.id },
      data: { createdAt: new Date('2026-12-01T10:00:00.000Z') },
    })
    const again = await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    assert.equal(again.status, 201)
    assert.equal(again.body.enrollment.status, 'pending')
    // повторная заявка должна нести дату подачи, а не старый createdAt первой записи
    assert.ok(new Date(again.body.enrollment.createdAt).getTime() > Date.parse('2026-12-01T10:00:00.000Z'))

    // активную запись тоже можно отменить, но завершённую — нет
    await ctx.prisma.enrollment.updateMany({ data: { status: 'completed' } })
    assert.equal((await client.delete(`/api/enrollments/${f.course.id}`, { token: studentToken })).status, 404)
    await ctx.prisma.enrollment.updateMany({ data: { status: 'expelled' } })
    const expelled = await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    assert.equal(expelled.status, 403)
    assert.equal(expelled.body.error.code, 'EXPELLED')
  })

  it('преподаватель отклоняет заявку и исключает студента; недопустимые переходы — 409', async () => {
    const sent = await client.post('/api/enrollments', { courseId: f.course.id }, { token: studentToken })
    const id = sent.body.enrollment.id
    assert.equal((await client.patch(`/api/teacher/enrollments/${id}`, { status: 'expelled' }, { token: teacherToken })).status, 409)
    assert.equal((await client.patch(`/api/teacher/enrollments/${id}`, { status: 'rejected' }, { token: teacherToken })).body.enrollment.status, 'rejected')
    assert.equal((await client.patch(`/api/teacher/enrollments/${id}`, { status: 'active' }, { token: teacherToken })).status, 409)
    assert.equal((await client.patch(`/api/teacher/enrollments/${id}`, { status: 'bogus' }, { token: teacherToken })).status, 400)
  })

  async function createFixtureStudent(email) {
    const { createUserInDb } = await import('./helpers.js')
    await createUserInDb(ctx.prisma, { role: 'student', email })
    return loginAs(client, email)
  }
})

describe('прогресс по урокам', () => {
  beforeEach(async () => {
    await enrollInDb(ctx.prisma, f.course.id, f.student.id)
  })

  it('без записи урок недоступен, с записью — отметка «пройден» идемпотентна и считает прогресс', async () => {
    const stranger = await ctx.prisma.user.create({
      data: {
        roleId: f.student.roleId,
        email: 'stranger@test.ru',
        passwordHash: f.student.passwordHash,
        firstName: 'Чужой',
        lastName: 'Студент',
        emailVerifiedAt: new Date(),
      },
    })
    const strangerToken = await loginAs(client, stranger.email)
    assert.equal((await client.get(`/api/lessons/${f.l1.id}`, { token: strangerToken })).body.error.code, 'NOT_ENROLLED')
    assert.equal((await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: strangerToken })).status, 403)

    const lesson = await client.get(`/api/lessons/${f.l1.id}`, { token: studentToken })
    assert.equal(lesson.body.lesson.done, false)
    assert.equal(lesson.body.next.type, 'lesson')

    const first = await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: studentToken })
    assert.equal(first.status, 200)
    assert.deepEqual(first.body.progress, { done: 1, total: 3, percent: 33 })
    const second = await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: studentToken })
    assert.deepEqual(second.body.progress, { done: 1, total: 3, percent: 33 })
    assert.equal(await ctx.prisma.lessonProgress.count(), 1)
  })

  it('следующий модуль закрыт, пока в предыдущем не пройдены уроки и тест (ДЗ не мешает)', async () => {
    const locked = await client.post(`/api/lessons/${f.l3.id}/progress`, {}, { token: studentToken })
    assert.equal(locked.status, 403)
    assert.equal(locked.body.error.code, 'MODULE_LOCKED')

    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: studentToken })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: studentToken })
    assert.equal((await client.get(`/api/lessons/${f.l3.id}`, { token: studentToken })).status, 403, 'без теста модуль закрыт')

    const passed = await takeTest(client, studentToken, f.test.id, f.right)
    assert.equal(passed.finish.body.attempt.passed, true)
    assert.equal((await client.post(`/api/lessons/${f.l3.id}/progress`, {}, { token: studentToken })).status, 200)

    const view = await client.get(`/api/student/courses/${f.course.id}`, { token: studentToken })
    assert.equal(view.body.progress.percent, 100)
    assert.equal(view.body.modules[1].unlocked, true)
  })

  it('снять отметку нельзя, если следующий материал уже пройден; можно после его отмены', async () => {
    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: studentToken })
    await client.post(`/api/lessons/${f.l2.id}/progress`, {}, { token: studentToken })
    await takeTest(client, studentToken, f.test.id, f.right)
    await client.post(`/api/lessons/${f.l3.id}/progress`, {}, { token: studentToken })

    const blocked = await client.delete(`/api/lessons/${f.l1.id}/progress`, { token: studentToken })
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.error.code, 'CANNOT_UNDO')

    // урок следующего модуля снять можно, после этого и первый
    assert.equal((await client.delete(`/api/lessons/${f.l3.id}/progress`, { token: studentToken })).body.done, false)
    const undone = await client.delete(`/api/lessons/${f.l1.id}/progress`, { token: studentToken })
    assert.equal(undone.status, 200)
    assert.equal(undone.body.progress.done, 1)
    // повторное снятие — тоже 200 (идемпотентно)
    assert.equal((await client.delete(`/api/lessons/${f.l1.id}/progress`, { token: studentToken })).status, 200)
  })

  it('снять отметку нельзя, если в следующем модуле уже сдано ДЗ', async () => {
    await client.post(`/api/lessons/${f.l1.id}/progress`, {}, { token: studentToken })
    // ДЗ второго модуля сдано (в обход блокировки — прямой записью, как после снятия отметок)
    await ctx.prisma.submission.create({ data: { homeworkId: f.hw2.id, studentId: f.student.id, content: 'Моя работа' } })
    const blocked = await client.delete(`/api/lessons/${f.l1.id}/progress`, { token: studentToken })
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.error.code, 'CANNOT_UNDO')
  })

  it('завершение курса выдаёт сертификат, который можно проверить по номеру', async () => {
    const hwDone = async (hw) =>
      ctx.prisma.submission.create({ data: { homeworkId: hw.id, studentId: f.student.id, status: 'graded', grade: 9, gradedAt: new Date() } })
    await hwDone(f.hw1)
    await hwDone(f.hw2)
    for (const lesson of [f.l1, f.l2]) await client.post(`/api/lessons/${lesson.id}/progress`, {}, { token: studentToken })
    await takeTest(client, studentToken, f.test.id, f.right)
    const last = await client.post(`/api/lessons/${f.l3.id}/progress`, {}, { token: studentToken })
    assert.match(last.body.certificate, /^LK-\d{4}-\d{5}$/)

    const enrollment = await ctx.prisma.enrollment.findFirst()
    assert.equal(enrollment.status, 'completed')
    const check = await client.get(`/api/certificates/${last.body.certificate}`)
    assert.equal(check.status, 200)
    assert.equal(check.body.certificate.courseTitle, 'Тестовый курс')
    assert.equal((await client.get('/api/certificates/LK-0000-00000')).status, 404)
    assert.equal((await client.get('/api/student/certificates', { token: studentToken })).body.items.length, 1)
  })
})
