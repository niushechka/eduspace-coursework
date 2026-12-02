// Тесты ролей и защищённых маршрутов: student / teacher (pending/approved) / admin.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createUserInDb, startTestServer, validStudent } from './helpers.js'

let ctx

before(async () => {
  ctx = await startTestServer()
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

async function registerAs(role, email) {
  const c = ctx.client()
  const res = await c.post('/api/auth/register', validStudent({ role, email }))
  return { client: c, token: res.body.accessToken, user: res.body.user }
}

async function loginAdmin() {
  await createUserInDb(ctx.prisma, { role: 'admin', email: 'admin@mail.ru' })
  const c = ctx.client()
  const res = await c.post('/api/auth/login', { email: 'admin@mail.ru', password: 'Passw0rdOk1' })
  return { client: c, token: res.body.accessToken, user: res.body.user }
}

describe('доступ по ролям', () => {
  it('без токена защищённые маршруты отвечают 401', async () => {
    assert.equal((await ctx.client().get('/api/admin/users')).status, 401)
    assert.equal((await ctx.client().get('/api/teacher/ping')).status, 401)
  })

  it('студент получает 403 на admin и teacher', async () => {
    const { client, token } = await registerAs('student', 's@mail.ru')
    const admin = await client.get('/api/admin/users', { token })
    assert.equal(admin.status, 403)
    assert.equal(admin.body.error.code, 'FORBIDDEN')
    assert.equal((await client.get('/api/teacher/ping', { token })).status, 403)
  })

  it('преподаватель в статусе pending получает 403 на teacher-эндпоинты, но может войти', async () => {
    const { client, token, user } = await registerAs('teacher', 't@mail.ru')
    assert.equal(user.status, 'pending')

    const me = await client.get('/api/auth/me', { token })
    assert.equal(me.status, 200)
    assert.equal(me.body.user.status, 'pending')

    const ping = await client.get('/api/teacher/ping', { token })
    assert.equal(ping.status, 403)
    assert.equal(ping.body.error.code, 'TEACHER_NOT_APPROVED')
    assert.equal((await client.get('/api/admin/users', { token })).status, 403)
  })

  it('администратор одобряет преподавателя — доступ открывается сразу', async () => {
    const teacher = await registerAs('teacher', 't@mail.ru')
    const admin = await loginAdmin()

    const list = await admin.client.get('/api/admin/users?status=pending', { token: admin.token })
    assert.equal(list.status, 200)
    assert.equal(list.body.total, 1)
    assert.equal(list.body.items[0].email, 't@mail.ru')

    const approve = await admin.client.patch(
      `/api/admin/users/${teacher.user.id}/status`,
      { status: 'active' },
      { token: admin.token },
    )
    assert.equal(approve.status, 200)
    assert.equal(approve.body.user.status, 'active')

    // тот же access-токен: статус берётся из БД, перелогин не нужен
    const ping = await teacher.client.get('/api/teacher/ping', { token: teacher.token })
    assert.equal(ping.status, 200)
    assert.equal(ping.body.ok, true)
  })

  it('отклонение заявки преподавателя удаляет аккаунт и не блокирует', async () => {
    const teacher = await registerAs('teacher', 'reject.me@mail.ru')
    const admin = await loginAdmin()

    const rejected = await admin.client.post(`/api/admin/users/${teacher.user.id}/reject-teacher`, undefined, {
      token: admin.token,
    })
    assert.equal(rejected.status, 200)
    assert.equal(rejected.body.ok, true)
    assert.equal(rejected.body.email, 'reject.me@mail.ru')
    assert.equal(rejected.body.mailSent, false) // без SMTP — лог/fallback

    const gone = await ctx.prisma.user.findUnique({ where: { id: teacher.user.id } })
    assert.equal(gone, null)

    const login = await ctx.client().post('/api/auth/login', { email: 'reject.me@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(login.status, 401)

    const pending = await admin.client.get('/api/admin/users?status=pending', { token: admin.token })
    assert.equal(pending.body.total, 0)

    // повторная регистрация с тем же email снова возможна
    const again = await ctx.client().post('/api/auth/register', validStudent({ role: 'teacher', email: 'reject.me@mail.ru' }))
    assert.equal(again.status, 201)
  })

  it('reject-teacher отклоняет только pending-преподавателя', async () => {
    const student = await registerAs('student', 's.reject@mail.ru')
    const teacher = await registerAs('teacher', 't.reject@mail.ru')
    const admin = await loginAdmin()
    const post = (id) => admin.client.post(`/api/admin/users/${id}/reject-teacher`, undefined, { token: admin.token })

    assert.equal((await post(student.user.id)).status, 400)
    await admin.client.patch(`/api/admin/users/${teacher.user.id}/status`, { status: 'active' }, { token: admin.token })
    assert.equal((await post(teacher.user.id)).status, 400)
    assert.equal((await post(admin.user.id)).status, 409)
    assert.equal((await post(9999)).status, 404)
  })

  it('регистрация преподавателя создаёт уведомление администратору; лента и прочтение работают', async () => {
    const admin = await loginAdmin()
    await registerAs('teacher', 'pending.note@mail.ru')

    const list = await admin.client.get('/api/notifications', { token: admin.token })
    assert.equal(list.status, 200)
    assert.equal(list.body.unread, 1)
    assert.match(list.body.items[0].title, /Новая заявка преподавателя: Гуща Анна/)
    assert.equal(list.body.items[0].body, 'pending.note@mail.ru')
    assert.equal(list.body.items[0].link, '/admin/users')

    const readOne = await admin.client.post(`/api/notifications/${list.body.items[0].id}/read`, {}, { token: admin.token })
    assert.equal(readOne.status, 200)
    assert.equal(readOne.body.notification.read, true)
    assert.equal((await admin.client.get('/api/notifications', { token: admin.token })).body.unread, 0)

    await registerAs('teacher', 'pending.note2@mail.ru')
    assert.equal((await admin.client.get('/api/notifications', { token: admin.token })).body.unread, 1)
    assert.equal((await admin.client.post('/api/notifications/read-all', {}, { token: admin.token })).body.updated, 1)
    assert.equal((await admin.client.get('/api/notifications', { token: admin.token })).body.unread, 0)
  })

  it('администратор не имеет доступа к teacher-эндпоинтам (роль не совпадает)', async () => {
    const admin = await loginAdmin()
    assert.equal((await admin.client.get('/api/teacher/ping', { token: admin.token })).status, 403)
  })
})

describe('управление пользователями (admin)', () => {
  it('блокировка отзывает сессии и запрещает вход', async () => {
    const student = await registerAs('student', 's@mail.ru')
    const admin = await loginAdmin()

    const blocked = await admin.client.patch(
      `/api/admin/users/${student.user.id}/status`,
      { status: 'blocked' },
      { token: admin.token },
    )
    assert.equal(blocked.status, 200)
    assert.equal(blocked.body.user.status, 'blocked')

    // текущий access-токен перестаёт работать сразу
    const me = await student.client.get('/api/auth/me', { token: student.token })
    assert.ok([401, 403].includes(me.status))
    assert.equal((await student.client.post('/api/auth/refresh', undefined)).status, 401)
    const login = await ctx.client().post('/api/auth/login', { email: 's@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(login.status, 403)

    // разблокировка возвращает доступ
    await admin.client.patch(`/api/admin/users/${student.user.id}/status`, { status: 'active' }, { token: admin.token })
    const again = await ctx.client().post('/api/auth/login', { email: 's@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(again.status, 200)
  })

  it('валидирует статус, id и не даёт менять собственный статус', async () => {
    const admin = await loginAdmin()
    const patch = (id, body) => admin.client.patch(`/api/admin/users/${id}/status`, body, { token: admin.token })

    assert.equal((await patch(admin.user.id, { status: 'blocked' })).status, 409)
    assert.equal((await patch(9999, { status: 'blocked' })).status, 404)
    assert.equal((await patch('abc', { status: 'blocked' })).status, 400)
    const student = await registerAs('student', 's@mail.ru')
    assert.equal((await patch(student.user.id, { status: 'weird' })).status, 400)
    assert.equal((await patch(student.user.id, { status: 'pending' })).status, 400) // pending только для преподавателей
  })

  it('администратор редактирует имя, email и роль пользователя', async () => {
    const student = await registerAs('student', 'edit.me@mail.ru')
    const admin = await loginAdmin()
    const patch = (id, body) => admin.client.patch(`/api/admin/users/${id}`, body, { token: admin.token })

    const renamed = await patch(student.user.id, {
      firstName: 'Мария',
      lastName: 'Иванова',
      middleName: 'Петровна',
      email: 'maria.ivanova@mail.ru',
    })
    assert.equal(renamed.status, 200)
    assert.equal(renamed.body.user.firstName, 'Мария')
    assert.equal(renamed.body.user.lastName, 'Иванова')
    assert.equal(renamed.body.user.middleName, 'Петровна')
    assert.equal(renamed.body.user.email, 'maria.ivanova@mail.ru')
    assert.equal(renamed.body.user.role, 'student')

    const promoted = await patch(student.user.id, { role: 'teacher' })
    assert.equal(promoted.status, 200)
    assert.equal(promoted.body.user.role, 'teacher')
    assert.equal(promoted.body.user.status, 'active')

    assert.equal((await patch(admin.user.id, { role: 'student' })).status, 409)
    assert.equal((await patch(9999, { firstName: 'Нет' })).status, 404)
    assert.equal((await patch(student.user.id, {})).status, 400)
    assert.equal((await patch(student.user.id, { email: 'not-an-email' })).status, 400)

    await registerAs('student', 'taken@mail.ru')
    const taken = await patch(student.user.id, { email: 'taken@mail.ru' })
    assert.equal(taken.status, 409)
    assert.equal(taken.body.error.code, 'EMAIL_TAKEN')
  })

  it('список пользователей: фильтры, поиск и пагинация', async () => {
    await registerAs('student', 'one@mail.ru')
    await registerAs('student', 'two@mail.ru')
    await registerAs('teacher', 'teach@mail.ru')
    const admin = await loginAdmin()
    const get = (qs) => admin.client.get(`/api/admin/users${qs}`, { token: admin.token })

    assert.equal((await get('')).body.total, 4)
    assert.equal((await get('?role=student')).body.total, 2)
    assert.equal((await get('?role=teacher&status=pending')).body.total, 1)
    assert.equal((await get('?status=active')).body.total, 3) // 2 студента + админ
    assert.equal((await get('?q=TWO')).body.items[0].email, 'two@mail.ru')
    const page = await get('?limit=2&page=2')
    assert.equal(page.body.items.length, 2)
    assert.equal((await get('?role=hacker')).status, 400)
  })
})
