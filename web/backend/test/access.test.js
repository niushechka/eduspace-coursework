// Доступ по ролям и владению: студент — только свои данные, преподаватель — только свои курсы, админ — всё.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, createUserInDb, enrollInDb, loginAs, startTestServer, takeTest } from './helpers.js'

let ctx
let f
let client
let student
let teacher
let admin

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
  await createUserInDb(ctx.prisma, { role: 'admin', email: 'admin@test.ru' })
  client = ctx.client()
  student = await loginAs(client, 'student@test.ru')
  teacher = await loginAs(client, 'teacher@test.ru')
  admin = await loginAs(client, 'admin@test.ru')
})

const makeUser = async (role, email, extra = {}) => {
  const user = await createUserInDb(ctx.prisma, { role, email, ...extra })
  return { user, token: await loginAs(client, email) }
}

describe('изоляция студентов', () => {
  it('студент не видит чужие уведомления, попытки и сдачи; кабинет показывает только его курсы', async () => {
    const peer = await makeUser('student', 'peer@test.ru')
    await enrollInDb(ctx.prisma, f.course.id, peer.user.id)

    await takeTest(client, peer.token, f.test.id, f.right)
    const note = await ctx.prisma.notification.create({ data: { userId: peer.user.id, title: 'Личное' } })
    assert.equal((await client.post(`/api/notifications/${note.id}/read`, {}, { token: student })).status, 404)
    assert.ok(!JSON.stringify((await client.get('/api/notifications', { token: student })).body).includes('Личное'))

    const dashboard = await client.get('/api/student/dashboard', { token: student })
    assert.equal(dashboard.body.courses.length, 1)
    // у студента нет попыток — у однокурсника есть, но в сводку они не попадают
    assert.equal(dashboard.body.recentGrades.length, 0)
    assert.equal((await client.get('/api/student/dashboard', { token: peer.token })).body.recentGrades.length, 1)

    // чужие сдачи не попадают в список ДЗ студента
    await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: 'Работа однокурсника' }, { token: peer.token })
    const own = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.equal(own.body.submissions.length, 0)
    assert.equal(own.body.status, 'none')
  })

  it('студент не заходит в кабинет преподавателя и админки; гость — 401', async () => {
    for (const path of ['/api/teacher/courses', '/api/teacher/gradebook?course=1', '/api/teacher/notifications', '/api/admin/courses', '/api/admin/categories']) {
      assert.equal((await client.get(path, { token: student })).status, 403, path)
      assert.equal((await client.get(path)).status, 401, path)
    }
    assert.equal((await client.get('/api/teacher/courses', { token: admin })).status, 403, 'админ — не преподаватель')
    assert.equal((await client.get('/api/student/dashboard', { token: teacher })).status, 403)
  })

  it('неодобренный преподаватель не получает доступ к кабинету', async () => {
    const pending = await makeUser('teacher', 'pending@test.ru')
    const res = await client.get('/api/teacher/courses', { token: pending.token })
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'TEACHER_NOT_APPROVED')
  })

  it('заблокированный курс и урок недоступны студенту', async () => {
    await client.patch(`/api/admin/lessons/${f.l2.id}`, { isBlocked: true, reason: 'Нарушение авторских прав' }, { token: admin })
    const view = await client.get(`/api/student/courses/${f.course.id}`, { token: student })
    assert.ok(!view.body.modules.flatMap((m) => m.items).some((i) => i.id === f.l2.id && i.type === 'lesson'))
    assert.equal((await client.get(`/api/lessons/${f.l2.id}`, { token: student })).status, 404)

    await client.patch(`/api/admin/courses/${f.course.id}`, { isBlocked: true, reason: 'Жалоба' }, { token: admin })
    assert.equal((await client.get(`/api/student/courses/${f.course.id}`, { token: student })).body.error.code, 'COURSE_BLOCKED')
    assert.equal((await client.get(`/api/lessons/${f.l1.id}`, { token: student })).body.error.code, 'COURSE_BLOCKED')
    assert.equal((await client.get(`/api/courses/${f.course.id}`)).status, 404)
  })
})

describe('изоляция преподавателей', () => {
  let other

  beforeEach(async () => {
    other = await makeUser('teacher', 'teacher2@test.ru', { teacherApproved: true })
  })

  it('чужой курс, модули, уроки, тесты, студенты, журнал и работы — 404', async () => {
    const sent = await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: 'Работа' }, { token: student })
    const submissionId = sent.body.submission.id
    const t = { token: other.token }
    const checks = [
      ['get', `/api/teacher/courses/${f.course.id}`],
      ['patch', `/api/teacher/courses/${f.course.id}`, { title: 'Взлом' }],
      ['delete', `/api/teacher/courses/${f.course.id}`],
      ['get', `/api/teacher/courses/${f.course.id}/students`],
      ['post', `/api/teacher/courses/${f.course.id}/modules`, { title: 'Чужой модуль' }],
      ['patch', `/api/teacher/modules/${f.m1.id}`, { title: 'Взлом' }],
      ['delete', `/api/teacher/modules/${f.m1.id}`],
      ['post', `/api/teacher/modules/${f.m1.id}/lessons`, { title: 'Взлом' }],
      ['patch', `/api/teacher/lessons/${f.l1.id}`, { title: 'Взлом' }],
      ['delete', `/api/teacher/lessons/${f.l1.id}`],
      ['patch', `/api/teacher/homeworks/${f.hw1.id}`, { title: 'Взлом' }],
      ['patch', `/api/teacher/tests/${f.test.id}`, { title: 'Взлом' }],
      ['post', `/api/teacher/tests/${f.test.id}/questions`, { text: 'Q', options: [{ text: 'a', correct: true }, { text: 'b' }] }],
      ['patch', `/api/teacher/questions/${f.q1.id}`, { text: 'Взлом' }],
      ['delete', `/api/teacher/questions/${f.q1.id}`],
      ['get', `/api/teacher/gradebook?course=${f.course.id}`],
      ['get', `/api/teacher/students/${f.student.id}`],
      ['get', `/api/teacher/submissions/${submissionId}`],
      ['patch', `/api/teacher/submissions/${submissionId}`, { status: 'accepted', grade: 10 }],
      ['patch', `/api/teacher/enrollments/${(await ctx.prisma.enrollment.findFirst()).id}`, { status: 'expelled' }],
    ]
    for (const [method, path, body] of checks) {
      const res = await client[method](path, method === 'get' || method === 'delete' ? t : body, method === 'get' || method === 'delete' ? undefined : t)
      assert.equal(res.status, 404, `${method.toUpperCase()} ${path} -> ${res.status}`)
    }
    // ничего не изменилось
    assert.equal((await ctx.prisma.course.findUnique({ where: { id: f.course.id } })).title, 'Тестовый курс')
    assert.equal((await ctx.prisma.lesson.findUnique({ where: { id: f.l1.id } })).title, 'Урок 1')

    // в списках чужих данных нет
    assert.equal((await client.get('/api/teacher/courses', t)).body.items.length, 0)
    assert.equal((await client.get('/api/teacher/submissions', t)).body.items.length, 0)
    assert.equal((await client.get('/api/teacher/violations', t)).body.items.length, 0)
    assert.equal((await client.get('/api/teacher/notifications', t)).body.items.length, 0)
  })

  it('владелец видит свои данные', async () => {
    const mine = await client.get('/api/teacher/courses', { token: teacher })
    assert.equal(mine.body.items.length, 1)
    assert.deepEqual(mine.body.items[0].counts, { lessons: 3, tests: 1, homework: 2 })
    assert.equal(mine.body.items[0].studentsCount, 1)
    assert.equal(mine.body.items[0].statusLabel, 'Опубликован')
  })
})

describe('кабинет преподавателя: редактор курса', () => {
  it('создаёт курс (черновик), модули, уроки, ДЗ, тесты и вопросы; публикация проверяет заполненность', async () => {
    const bad = await client.post('/api/teacher/courses', { title: 'Ко', description: 'коротко', category: 'Тестовая категория' }, { token: teacher })
    assert.equal(bad.status, 400)
    assert.ok(bad.body.error.fields.title)

    const created = await client.post(
      '/api/teacher/courses',
      { title: 'Новый курс', description: 'Описание нового курса не короче двадцати символов', categoryId: f.category.id },
      { token: teacher },
    )
    assert.equal(created.status, 201)
    assert.equal(created.body.course.status, 'draft')
    const courseId = created.body.course.id

    // публикация пустого курса запрещена
    const early = await client.patch(`/api/teacher/courses/${courseId}`, { status: 'published' }, { token: teacher })
    assert.equal(early.status, 409)
    assert.equal(early.body.error.code, 'PUBLISH_BLOCKED')
    assert.match(early.body.error.fields.issues, /хотя бы один урок/)

    const module = await client.post(`/api/teacher/courses/${courseId}/modules`, { title: 'Первый' }, { token: teacher })
    const moduleId = module.body.module.id
    const lesson = await client.post(`/api/teacher/modules/${moduleId}/lessons`, { title: 'Вводный урок', minutes: 25, content: 'Текст' }, { token: teacher })
    assert.equal(lesson.status, 201)
    assert.equal(lesson.body.item.minutes, 25)
    assert.equal((await client.patch(`/api/teacher/lessons/${lesson.body.item.id}`, { minutes: 0 }, { token: teacher })).status, 400)

    const hw = await client.post(`/api/teacher/modules/${moduleId}/homeworks`, {}, { token: teacher })
    assert.equal(hw.body.item.max, 10, 'как в интерфейсе: по умолчанию 10 баллов')
    // у ДЗ нет описания и дедлайна — публикация блокируется
    const noHw = await client.patch(`/api/teacher/courses/${courseId}`, { status: 'published' }, { token: teacher })
    assert.match(noHw.body.error.fields.issues, /ДЗ «Новое домашнее задание»/)
    const hwOk = await client.patch(
      `/api/teacher/homeworks/${hw.body.item.id}`,
      { title: 'Эссе', description: 'Напишите эссе', due: '2027-01-15', max: 20, requirements: ['1 страница'], accept: ['pdf', '.docx'] },
      { token: teacher },
    )
    assert.equal(hwOk.body.item.max, 20)
    assert.deepEqual(hwOk.body.item.accept, ['.pdf', '.docx'])
    assert.equal((await client.patch(`/api/teacher/homeworks/${hw.body.item.id}`, { max: 101 }, { token: teacher })).status, 400)

    // форматы ответа: по умолчанию все категории, преподаватель выбирает ключи из каталога, минимум одна
    const ALL = ['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']
    assert.deepEqual(hw.body.item.answerFormats, ALL)
    const hwUrl = `/api/teacher/homeworks/${hw.body.item.id}`
    const images = await client.patch(hwUrl, { answerFormats: ['image'] }, { token: teacher })
    assert.deepEqual(images.body.item.answerFormats, ['image'])
    for (const bad of [[], ['link'], ['text'], ['file'], 'image', ['image', 5], ['Image']]) {
      const res = await client.patch(hwUrl, { answerFormats: bad }, { token: teacher })
      assert.equal(res.status, 400, JSON.stringify(bad))
      assert.ok(res.body.error.fields.answerFormats)
    }
    const dedup = await client.patch(hwUrl, { answerFormats: ['code', 'document', 'code', 'text_field'] }, { token: teacher })
    assert.deepEqual(dedup.body.item.answerFormats, ['text_field', 'document', 'code'], 'без повторов, в каноническом порядке')
    const archiveHw = await client.post(`/api/teacher/modules/${moduleId}/homeworks`, { answerFormats: ['archive'] }, { token: teacher })
    assert.deepEqual(archiveHw.body.item.answerFormats, ['archive'])
    assert.equal((await client.post(`/api/teacher/modules/${moduleId}/homeworks`, { answerFormats: [] }, { token: teacher })).status, 400)
    // черновик для проверки не нужен — иначе он блокирует публикацию ниже
    assert.equal((await client.delete(`/api/teacher/homeworks/${archiveHw.body.item.id}`, { token: teacher })).status, 204)

    // тест: вопросы с валидацией, зачёт в баллах (passScore) пересчитывается в проценты
    const test = await client.post(`/api/teacher/modules/${moduleId}/tests`, { title: 'Тест' }, { token: teacher })
    const testId = test.body.item.id
    const badQuestion = (options) => client.post(`/api/teacher/tests/${testId}/questions`, { text: 'Вопрос?', options }, { token: teacher })
    assert.equal((await badQuestion([{ text: 'один', correct: true }])).status, 400, 'нужно минимум два варианта')
    assert.equal((await badQuestion([{ text: 'а' }, { text: 'б' }])).status, 400, 'нужен верный ответ')
    assert.equal((await badQuestion([{ text: 'а', correct: true }, { text: '  ' }])).status, 400, 'пустой вариант')
    const q = await badQuestion([{ text: 'а', correct: true }, { text: 'б', correct: true }, { text: 'в' }])
    assert.equal(q.status, 201)
    assert.equal(q.body.question.kind, 'multiple')
    await client.post(`/api/teacher/tests/${testId}/questions`, { text: 'Второй?', explanation: 'Потому что', options: [{ text: 'да', correct: true }, { text: 'нет' }] }, { token: teacher })
    await client.post(`/api/teacher/tests/${testId}/questions`, { text: 'Третий?', options: [{ text: 'да', correct: true }, { text: 'нет' }] }, { token: teacher })
    const patched = await client.patch(`/api/teacher/tests/${testId}`, { passScore: 2, maxAttempts: 5, timeLimitMin: 30 }, { token: teacher })
    assert.equal(patched.body.item.passingScore, 67)
    assert.equal(patched.body.item.passScore, 2)
    assert.equal((await client.patch(`/api/teacher/tests/${testId}`, { passScore: 4 }, { token: teacher })).status, 400)
    assert.equal((await client.patch(`/api/teacher/tests/${testId}`, { maxAttempts: 11 }, { token: teacher })).status, 400)

    const published = await client.patch(`/api/teacher/courses/${courseId}`, { status: 'published' }, { token: teacher })
    assert.equal(published.status, 200)
    assert.equal(published.body.course.statusLabel, 'Опубликован')
    const catalog = await client.get('/api/courses?q=Новый курс')
    assert.equal(catalog.body.items.length, 1)

    // порядок элементов: перемещение тестa вверх меняет порядок в модуле
    const tree = await client.get(`/api/teacher/courses/${courseId}`, { token: teacher })
    assert.deepEqual(tree.body.modules[0].items.map((i) => i.type), ['lesson', 'homework', 'test'])
    await client.post(`/api/teacher/tests/${testId}/move`, { dir: -1 }, { token: teacher })
    const moved = await client.get(`/api/teacher/courses/${courseId}`, { token: teacher })
    assert.deepEqual(moved.body.modules[0].items.map((i) => i.type), ['lesson', 'test', 'homework'])
    assert.equal(moved.body.modules[0].items[1].questions.length, 3)
  })

  it('вопросы теста с попытками студентов менять нельзя (кроме текста), курс со студентами не удаляется', async () => {
    await takeTest(client, student, f.test.id, f.right)
    const options = [{ text: 'новый', correct: true }, { text: 'старый' }]
    const res = await client.patch(`/api/teacher/questions/${f.q1.id}`, { text: 'Исправлено', options }, { token: teacher })
    assert.equal(res.status, 409)
    assert.equal(res.body.error.code, 'TEST_HAS_ATTEMPTS')
    assert.equal((await client.patch(`/api/teacher/questions/${f.q1.id}`, { text: 'Исправлено', explanation: 'Новое пояснение' }, { token: teacher })).status, 200)
    assert.equal((await client.delete(`/api/teacher/questions/${f.q1.id}`, { token: teacher })).status, 409)
    assert.equal((await client.delete(`/api/teacher/tests/${f.test.id}`, { token: teacher })).status, 409)
    assert.equal((await client.delete(`/api/teacher/courses/${f.course.id}`, { token: teacher })).status, 409)
    assert.equal((await client.delete(`/api/teacher/modules/${f.m1.id}`, { token: teacher })).status, 409)
    // урок без работ студентов удалить можно, порядок пересчитывается
    assert.equal((await client.delete(`/api/teacher/lessons/${f.l2.id}`, { token: teacher })).status, 204)
  })

  it('заблокированный администратором курс нельзя опубликовать', async () => {
    await ctx.prisma.course.update({ where: { id: f.course.id }, data: { status: 'draft', isBlocked: true, blockReason: 'Жалоба' } })
    const res = await client.patch(`/api/teacher/courses/${f.course.id}`, { status: 'published' }, { token: teacher })
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'COURSE_BLOCKED')
    const mine = await client.get('/api/teacher/courses', { token: teacher })
    assert.match(mine.body.items[0].blockedReason, /Жалоба/)
    assert.equal(mine.body.items[0].displayStatus, 'blocked')
  })
})

describe('кабинет преподавателя: студенты, работы, журнал', () => {
  let students

  /** Три студента с оценками за ДЗ 1 (из 10): 10 — отличник, 7 — обычный, 5 — отстаёт. */
  async function gradedStudents() {
    students = []
    for (const [email, grade] of [['top@test.ru', 10], ['mid@test.ru', 7], ['low@test.ru', 5]]) {
      const { user, token } = await makeUser('student', email)
      await enrollInDb(ctx.prisma, f.course.id, user.id)
      const sent = await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: email }, { token })
      const review = await client.patch(`/api/teacher/submissions/${sent.body.submission.id}`, { status: 'accepted', grade, feedback: 'Проверено' }, { token: teacher })
      assert.equal(review.status, 200)
      students.push({ user, token, grade, submissionId: sent.body.submission.id })
    }
  }

  it('успеваемость: средний балл по выполненным работам и статусы по порогам (отстаёт < 6, отличник ≥ 9)', async () => {
    await gradedStudents()
    const res = await client.get(`/api/teacher/courses/${f.course.id}/students`, { token: teacher })
    const by = Object.fromEntries(res.body.items.map((s) => [s.email, s]))
    assert.equal(by['top@test.ru'].avg, 10)
    assert.equal(by['top@test.ru'].avgStatus, 'top')
    assert.equal(by['mid@test.ru'].avgStatus, null)
    assert.equal(by['low@test.ru'].avgStatus, 'low')
    // у студента без оценок среднего нет — он не «отстающий»
    assert.equal(by['student@test.ru'].avg, null)
    assert.equal(by['student@test.ru'].avgStatus, null)

    const book = await client.get(`/api/teacher/gradebook?course=${f.course.id}`, { token: teacher })
    assert.deepEqual(book.body.items.map((i) => [i.type, i.max]), [['homework', 10], ['test', 2], ['homework', 10]])
    const row = book.body.rows.find((r) => r.email === 'low@test.ru')
    assert.equal(row.grades[`homework:${f.hw1.id}`], 5)
    assert.equal(row.avgStatus, 'low')
    assert.equal((await client.get('/api/teacher/gradebook', { token: teacher })).status, 400)
  })

  it('оценка работы: статус, баллы, комментарий, уведомление студенту; возврат на доработку', async () => {
    const { token } = await makeUser('student', 'x@test.ru')
    await enrollInDb(ctx.prisma, f.course.id, (await ctx.prisma.user.findUnique({ where: { email: 'x@test.ru' } })).id)
    const sent = await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: 'v1' }, { token })
    const id = sent.body.submission.id
    const patch = (body) => client.patch(`/api/teacher/submissions/${id}`, body, { token: teacher })

    assert.equal((await patch({ status: 'accepted', grade: 11 })).status, 400, 'балл выше максимума')
    assert.equal((await patch({ status: 'accepted', grade: -1 })).status, 400, 'отрицательная оценка')
    assert.equal((await patch({ status: 'accepted', grade: 8.5 })).status, 400, 'дробная оценка')
    assert.equal((await patch({ status: 'accepted', grade: '8.0' })).status, 400, 'строка с десятичной точкой')
    assert.equal((await patch({ status: 'accepted', grade: 'abc' })).status, 400, 'буквы в оценке')
    assert.equal((await patch({ status: 'accepted' })).status, 400, 'принять без оценки нельзя')
    assert.equal((await patch({ status: 'rework', grade: 4 })).status, 400, 'на доработку — нужен комментарий')
    const rework = await patch({ status: 'rework', grade: 4, feedback: 'Добавьте выводы' })
    assert.equal(rework.body.submission.status, 'rework')
    assert.equal(rework.body.submission.statusLabel, 'На доработку')

    // Вкладка «Домашние задания» студента строится из /student/courses/:id —
    // после возврата статус должен быть rework, а не исчезнуть / остаться review.
    const courseView = await client.get(`/api/student/courses/${f.course.id}`, { token })
    const hwItem = courseView.body.modules.flatMap((m) => m.items).find((i) => i.type === 'homework' && i.id === f.hw1.id)
    assert.equal(hwItem?.submissionStatus, 'rework')
    assert.equal(hwItem?.submissionLabel, 'На доработку')
    const dash = await client.get('/api/student/dashboard', { token })
    assert.ok(dash.body.stats.pendingHomework >= 1, 'ДЗ на доработку учитывается в счётчике')
    assert.equal((await client.get(`/api/homeworks/${f.hw1.id}`, { token })).body.status, 'rework')

    const notes = await client.get('/api/notifications', { token })
    assert.match(notes.body.items[0].title, /возвращено на доработку/)

    // студент сдаёт заново; прежняя попытка в истории «previous»
    const second = await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: 'v2' }, { token })
    const queue = await client.get('/api/teacher/submissions?status=review', { token: teacher })
    const item = queue.body.items.find((s) => s.id === second.body.submission.id)
    assert.equal(item.n, 2)
    assert.equal(item.previous[0].status, 'rework')
    assert.equal(item.previous[0].feedback, 'Добавьте выводы')
    // старую попытку после новой оценить нельзя
    assert.equal((await patch({ status: 'accepted', grade: 8 })).body.error.code, 'NOT_LATEST')

    const accepted = await client.patch(`/api/teacher/submissions/${second.body.submission.id}`, { status: 'accepted', grade: 9, feedback: 'Хорошо' }, { token: teacher })
    assert.equal(accepted.body.submission.status, 'accepted')
    assert.match((await client.get('/api/notifications', { token })).body.items[0].title, /проверил ДЗ «ДЗ 1»: 9 из 10/)
  })

  it('страница студента: попытки с ответами, нарушения и ДЗ; чужой студент — 404', async () => {
    const { attemptId } = await takeTest(client, student, f.test.id, f.wrong)
    await client.post('/api/homeworks/' + f.hw1.id + '/submission', { content: 'Работа' }, { token: student })
    const res = await client.get(`/api/teacher/students/${f.student.id}?course=${f.course.id}`, { token: teacher })
    assert.equal(res.status, 200)
    assert.equal(res.body.student.name, 'Тестов Тест')
    const [course] = res.body.courses
    const t = course.tests.find((x) => x.id === f.test.id)
    assert.equal(t.attempts.length, 1)
    assert.equal(t.attempts[0].id, attemptId)
    assert.equal(t.attempts[0].answers.length, 2)
    assert.equal(t.attempts[0].answers[0].correct, false)
    assert.equal(t.questions[0].options.some((o) => o.correct), true, 'преподавателю верные ответы видны')
    assert.equal(course.homeworks.find((h) => h.id === f.hw1.id).submissions.length, 1)

    const stranger = await makeUser('student', 'stranger@test.ru')
    assert.equal((await client.get(`/api/teacher/students/${stranger.user.id}`, { token: teacher })).status, 404)
  })
})

describe('кабинет администратора', () => {
  it('категории: создание, уникальность, правка, удаление только пустой', async () => {
    const created = await client.post('/api/admin/categories', { name: 'Маркетинг', description: 'Реклама' }, { token: admin })
    assert.equal(created.status, 201)
    assert.equal(created.body.category.slug, 'marketing')
    const dup = await client.post('/api/admin/categories', { name: 'Маркетинг' }, { token: admin })
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error.code, 'CATEGORY_EXISTS')
    assert.equal((await client.post('/api/admin/categories', { name: 'М' }, { token: admin })).status, 400)

    const id = created.body.category.id
    assert.equal((await client.patch(`/api/admin/categories/${id}`, { description: '' }, { token: admin })).body.category.description, '')
    assert.equal((await client.patch(`/api/admin/categories/${f.category.id}`, { name: 'Маркетинг' }, { token: admin })).status, 409)

    // Переименование существующей категории сразу видно в публичном каталоге и в курсах
    const renamed = await client.patch(
      `/api/admin/categories/${f.category.id}`,
      { name: '1234567', description: f.category.description ?? '' },
      { token: admin },
    )
    assert.equal(renamed.status, 200)
    assert.equal(renamed.body.category.name, '1234567')
    const publicCats = await client.get('/api/categories')
    assert.equal(publicCats.status, 200)
    assert.ok(publicCats.body.items.some((c) => c.id === f.category.id && c.name === '1234567'))
    assert.ok(!publicCats.body.items.some((c) => c.id === f.category.id && c.name !== '1234567'))
    const courses = await client.get('/api/courses?perPage=100')
    const linked = courses.body.items.filter((c) => c.category?.id === f.category.id)
    assert.ok(linked.length > 0)
    assert.ok(linked.every((c) => c.category.name === '1234567'))
    assert.equal(
      (await client.patch(`/api/admin/categories/${f.category.id}`, { name: f.category.name }, { token: admin })).status,
      200,
    )

    assert.equal((await client.delete(`/api/admin/categories/${f.category.id}`, { token: admin })).body.error.code, 'CATEGORY_NOT_EMPTY')
    assert.equal((await client.delete(`/api/admin/categories/${id}`, { token: admin })).status, 204)
    assert.equal((await client.delete(`/api/admin/categories/${id}`, { token: admin })).status, 404)
  })

  it('курсы: список как в AdminDataProvider, блокировка с причиной, жалобы, фильтры, CRUD', async () => {
    const list = await client.get('/api/admin/courses', { token: admin })
    const course = list.body.items[0]
    assert.equal(course.title, 'Тестовый курс')
    assert.equal(course.students, 1)
    assert.equal(course.status, 'published')
    assert.deepEqual(course.modules.map((m) => [m.title, m.lessons.length, m.tests, m.homework]), [['Модуль 1', 2, 1, 1], ['Модуль 2', 1, 0, 1]])

    assert.equal((await client.patch(`/api/admin/courses/${f.course.id}`, { isBlocked: true }, { token: admin })).status, 400, 'нужна причина')
    const blocked = await client.patch(`/api/admin/courses/${f.course.id}`, { isBlocked: true, reason: 'Жалоба на материалы', complaints: 3, complaintNote: 'Жалобы: 3' }, { token: admin })
    assert.equal(blocked.body.course.status, 'blocked')
    assert.equal(blocked.body.course.statusLabel, 'Заблокирован')
    assert.equal(blocked.body.course.reason, 'Жалоба на материалы')
    assert.equal((await client.get('/api/admin/courses?status=blocked', { token: admin })).body.items.length, 1)
    assert.equal((await client.get('/api/admin/courses?status=published', { token: admin })).body.items.length, 0)
    assert.equal((await client.get('/api/admin/courses?status=nope', { token: admin })).status, 400)
    assert.equal((await client.get('/api/courses')).body.items.length, 0, 'в каталоге заблокированного курса нет')
    assert.match((await client.get('/api/teacher/notifications', { token: teacher })).body.items[0].title, /заблокирован администратором/)

    const studentBlockedNotes = await client.get('/api/notifications', { token: student })
    const blockedNote = studentBlockedNotes.body.items.find((n) => /заблокирован/.test(n.title))
    assert.ok(blockedNote, 'студент получает уведомление о блокировке')
    assert.equal(blockedNote.title, `Курс «${f.course.title}» заблокирован`)
    assert.equal(blockedNote.body, null, 'причина блокировки студенту не передаётся')
    assert.equal(blockedNote.link, '/my-courses')
    assert.ok(!JSON.stringify(blockedNote).includes('Жалоба на материалы'))

    const unblocked = await client.patch(`/api/admin/courses/${f.course.id}`, { isBlocked: false }, { token: admin })
    assert.equal(unblocked.body.course.reason, '')
    assert.equal((await client.get('/api/courses')).body.items.length, 1)

    const studentUnblockedNotes = await client.get('/api/notifications', { token: student })
    const unblockedNote = studentUnblockedNotes.body.items.find((n) => /разблокирован/.test(n.title))
    assert.ok(unblockedNote, 'студент получает уведомление о разблокировке')
    assert.equal(unblockedNote.title, `Курс «${f.course.title}» разблокирован`)
    assert.equal(unblockedNote.body, null)
    assert.equal(unblockedNote.link, '/my-courses')

    // создание курса администратором и удаление (курс со студентами удалять нельзя)
    const created = await client.post(
      '/api/admin/courses',
      { teacherId: f.teacher.id, categoryId: f.category.id, title: 'Админский курс', description: 'Описание курса, созданного администратором' },
      { token: admin },
    )
    assert.equal(created.status, 201)
    assert.equal(created.body.course.status, 'draft')
    assert.equal((await client.delete(`/api/admin/courses/${created.body.course.id}`, { token: admin })).status, 204)
    assert.equal((await client.delete(`/api/admin/courses/${f.course.id}`, { token: admin })).body.error.code, 'COURSE_HAS_STUDENTS')
    assert.equal((await client.post('/api/admin/courses', { teacherId: f.student.id, categoryId: f.category.id, title: 'Курс', description: 'Описание курса не короче 20 символов' }, { token: admin })).status, 400)
  })

  it('преподаватель может запросить разблокировку курса; дубликат запрещён; админ одобряет и отклоняет', async () => {
    assert.equal(
      (await client.post(`/api/teacher/courses/${f.course.id}/unblock-request`, { message: 'Исправил материалы' }, { token: teacher })).status,
      409,
      'курс ещё не заблокирован',
    )

    await client.patch(`/api/admin/courses/${f.course.id}`, { isBlocked: true, reason: 'Жалоба на материалы' }, { token: admin })

    const created = await client.post(
      `/api/teacher/courses/${f.course.id}/unblock-request`,
      { message: 'Исправил материалы курса' },
      { token: teacher },
    )
    assert.equal(created.status, 201)
    assert.equal(created.body.unblockRequest.status, 'pending')

    const dup = await client.post(
      `/api/teacher/courses/${f.course.id}/unblock-request`,
      { message: 'Ещё раз' },
      { token: teacher },
    )
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error.code, 'UNBLOCK_REQUEST_EXISTS')

    const teacherView = await client.get(`/api/teacher/courses/${f.course.id}`, { token: teacher })
    assert.equal(teacherView.body.course.unblockRequestPending, true)
    assert.equal(teacherView.body.course.unblockRequest.message, 'Исправил материалы курса')

    const adminList = await client.get('/api/admin/courses?status=unblock', { token: admin })
    assert.equal(adminList.body.items.length, 1)
    assert.equal(adminList.body.pendingUnblockRequests, 1)
    assert.equal(adminList.body.items[0].unblockRequestPending, true)

    const adminNotes = await client.get('/api/notifications', { token: admin })
    assert.ok(adminNotes.body.items.some((n) => /разблокировку курса/i.test(n.title)))

    const rejected = await client.post(
      `/api/admin/courses/${f.course.id}/unblock-request`,
      { action: 'reject', note: 'Недостаточно правок' },
      { token: admin },
    )
    assert.equal(rejected.status, 200)
    assert.equal(rejected.body.course.isBlocked, true)
    assert.equal(rejected.body.course.unblockRequestPending, false)

    const afterReject = await client.get('/api/teacher/notifications', { token: teacher })
    assert.ok(afterReject.body.items.some((n) => /отклонена/i.test(n.title)))

    const again = await client.post(
      `/api/teacher/courses/${f.course.id}/unblock-request`,
      { message: 'Доработал ещё' },
      { token: teacher },
    )
    assert.equal(again.status, 201)

    const approved = await client.post(
      `/api/admin/courses/${f.course.id}/unblock-request`,
      { action: 'approve', note: 'Спасибо' },
      { token: admin },
    )
    assert.equal(approved.status, 200)
    assert.equal(approved.body.course.isBlocked, false)
    assert.equal(approved.body.course.unblockRequestPending, false)
    assert.equal((await client.get('/api/admin/courses', { token: admin })).body.pendingUnblockRequests, 0)

    const studentNotesAfterApprove = await client.get('/api/notifications', { token: student })
    const approveNote = studentNotesAfterApprove.body.items.find((n) => n.title === `Курс «${f.course.title}» разблокирован`)
    assert.ok(approveNote, 'одобрение заявки уведомляет студентов о разблокировке')
    assert.equal(approveNote.body, null)
    assert.ok(!JSON.stringify(approveNote).includes('Спасибо'))
  })

  it('блокировка урока требует причину; преподаватель не может блокировать', async () => {
    assert.equal((await client.patch(`/api/admin/lessons/${f.l1.id}`, { isBlocked: true }, { token: admin })).status, 400)
    assert.equal((await client.patch(`/api/admin/lessons/${f.l1.id}`, { isBlocked: true, reason: 'Устарел' }, { token: teacher })).status, 403)
    const res = await client.patch(`/api/admin/lessons/${f.l1.id}`, { isBlocked: true, reason: 'Устарел' }, { token: admin })
    assert.equal(res.body.lesson.isBlocked, true)
    const list = await client.get('/api/admin/courses', { token: admin })
    assert.equal(list.body.items[0].modules[0].lessons.find((l) => l.id === f.l1.id).reason, 'Устарел')
  })
})

describe('каталог курсов', () => {
  beforeEach(async () => {
    const mk = (title, level, hours, slug, description = 'Описание каталога курсов для тестирования фильтров') =>
      ctx.prisma.course.create({ data: { title, description, level, durationHours: hours, slug, categoryId: f.category.id, teacherId: f.teacher.id } })
    const python = await mk('Основы Python', 'Начальный', 36, 'py')
    await mk('Алгоритмы', 'Продвинутый', 52, 'algo')
    await mk('Визуализация', 'Средний', 20, 'viz')
    await mk('Черновик', 'Средний', 20, 'draft').then((c) => ctx.prisma.course.update({ where: { id: c.id }, data: { status: 'draft' } }))
    await enrollInDb(ctx.prisma, python.id, f.student.id)
  })

  it('фильтры level и duration, поиск q, сортировка и пагинация', async () => {
    const titles = (res) => res.body.items.map((c) => c.title)
    assert.equal((await client.get('/api/courses')).body.total, 4, 'черновики не показываются')
    assert.deepEqual(titles(await client.get('/api/courses?level=Продвинутый')), ['Алгоритмы'])
    assert.deepEqual(titles(await client.get('/api/courses?duration=short')), ['Визуализация'])
    assert.deepEqual(titles(await client.get('/api/courses?duration=medium')).sort(), ['Основы Python', 'Тестовый курс'].sort())
    assert.deepEqual(titles(await client.get('/api/courses?duration=long')), ['Алгоритмы'])
    assert.deepEqual(titles(await client.get('/api/courses?q=python')), ['Основы Python'])
    assert.deepEqual(titles(await client.get('/api/courses?q=Тестов')).includes('Тестовый курс'), true)

    assert.deepEqual(titles(await client.get('/api/courses?sort=title')), ['Алгоритмы', 'Визуализация', 'Основы Python', 'Тестовый курс'])
    assert.equal(titles(await client.get('/api/courses?sort=hours'))[0], 'Визуализация')
    const popular = await client.get('/api/courses?sort=popular')
    assert.ok(['Основы Python', 'Тестовый курс'].includes(popular.body.items[0].title))
    assert.equal(popular.body.items[0].studentsCount, 1)

    const page = await client.get('/api/courses?sort=title&perPage=3&page=2')
    assert.deepEqual(titles(page), ['Тестовый курс'])
    assert.equal(page.body.pages, 2)
    assert.equal(page.body.total, 4)

    for (const bad of ['level=Эксперт', 'duration=forever', 'sort=random', 'category=abc']) {
      assert.equal((await client.get(`/api/courses?${bad}`)).status, 400, bad)
    }
  })

  it('поиск q находит опубликованные курсы по фамилии и ФИО преподавателя', async () => {
    const tutor = await createUserInDb(ctx.prisma, {
      role: 'teacher',
      email: 'sidorov.catalog@test.ru',
      teacherApproved: true,
      firstName: 'Пётр',
      lastName: 'СидоровКаталог',
      middleName: 'Ильич',
    })
    await ctx.prisma.course.create({
      data: {
        title: 'Курс без фамилии в названии',
        description: 'Описание без упоминания преподавателя в тексте',
        level: 'Средний',
        durationHours: 24,
        slug: 'by-teacher-surname',
        status: 'published',
        categoryId: f.category.id,
        teacherId: tutor.id,
      },
    })

    const bySurname = await client.get('/api/courses?q=СидоровКаталог')
    assert.equal(bySurname.status, 200)
    assert.deepEqual(
      bySurname.body.items.map((c) => c.title),
      ['Курс без фамилии в названии'],
    )

    const byFull = await client.get('/api/courses?q=СидоровКаталог%20Пётр')
    assert.equal(byFull.status, 200)
    assert.deepEqual(
      byFull.body.items.map((c) => c.title),
      ['Курс без фамилии в названии'],
    )

    const byMiddle = await client.get('/api/courses?q=Ильич')
    assert.equal(byMiddle.status, 200)
    assert.ok(byMiddle.body.items.some((c) => c.title === 'Курс без фамилии в названии'))
  })

  it('карточка курса содержит поля каталога: slug, уровень, часы, обложку', async () => {
    const res = await client.get(`/api/courses/${f.course.id}`)
    assert.equal(res.body.course.slug, 'test-course')
    assert.equal(res.body.course.level, 'Средний')
    assert.equal(res.body.course.hours, 30)
    assert.equal(res.body.course.modules.length, 2)
    assert.equal(res.body.course.student, undefined, 'гостю программа с прогрессом не отдаётся')
    // записанному студенту — отдаётся
    const own = await client.get(`/api/courses/${f.course.id}`, { token: student })
    assert.equal(own.body.course.student.progress.total, 3)
  })
})

describe('уведомления и кабинет студента', () => {
  it('прочитать одно и все уведомления; панель студента с курсами и ближайшими сроками', async () => {
    await ctx.prisma.notification.createMany({
      data: [1, 2, 3].map((i) => ({ userId: f.student.id, title: `Уведомление ${i}`, createdAt: new Date(Date.now() - i * 1000) })),
    })
    const before = await client.get('/api/notifications', { token: student })
    assert.equal(before.body.unread, 3)
    const first = before.body.items[0]
    const read = await client.post(`/api/notifications/${first.id}/read`, {}, { token: student })
    assert.equal(read.body.notification.read, true)
    assert.equal((await client.get('/api/notifications', { token: student })).body.unread, 2)
    assert.equal((await client.post('/api/notifications/read-all', {}, { token: student })).body.updated, 2)
    assert.equal((await client.get('/api/notifications', { token: student })).body.unread, 0)
    assert.equal((await client.post('/api/notifications/999999/read', {}, { token: student })).status, 404)

    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { deadline: new Date(Date.now() + 2 * 86_400_000) } })
    const dashboard = await client.get('/api/student/dashboard', { token: student })
    assert.equal(dashboard.status, 200)
    assert.equal(dashboard.body.courses[0].progress.total, 3)
    assert.equal(dashboard.body.courses[0].current.type, 'lesson')
    assert.equal(dashboard.body.deadlines[0].title, 'ДЗ 1')
    assert.equal(dashboard.body.stats.pendingHomework, 1)
    assert.equal(dashboard.body.unreadNotifications, 0)
  })
})
