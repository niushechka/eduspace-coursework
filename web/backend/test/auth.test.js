// Тесты авторизации: регистрация, вход, токены, refresh-ротация, выход, смена пароля.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import {
  createUserInDb,
  refreshCookieOf,
  registerVerified,
  startTestServer,
  validStudent,
} from './helpers.js'

let ctx

before(async () => {
  // reuseGraceMs: 0 — повторное предъявление ротированного refresh сразу считается кражей
  ctx = await startTestServer({ refresh: { reuseGraceMs: 0 } })
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

async function markVerified(email = 'anna.guscha@mail.ru') {
  await ctx.prisma.user.update({
    where: { email },
    data: { emailVerifiedAt: new Date() },
  })
}

describe('POST /api/auth/register', () => {
  it('регистрирует студента: 201, без сессии, письмо с подтверждением', async () => {
    const c = ctx.client()
    const res = await c.post('/api/auth/register', validStudent())

    assert.equal(res.status, 201)
    assert.equal(res.body.user.role, 'student')
    assert.equal(res.body.user.status, 'active')
    assert.equal(res.body.user.email, 'anna.guscha@mail.ru')
    assert.match(res.body.message, /проверьте почту/i)
    assert.equal(res.body.accessToken, undefined)
    assert.equal(JSON.stringify(res.body).includes('passwordHash'), false)
    assert.equal(refreshCookieOf(res.setCookies), undefined)

    const user = await ctx.prisma.user.findUnique({ where: { email: 'anna.guscha@mail.ru' } })
    assert.equal(user.emailVerifiedAt, null)

    const rows = await ctx.prisma.emailVerificationToken.findMany()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].usedAt, null)
    assert.ok(ctx.mailer.outbox[0].text.includes('/verify-email?token='))
  })

  it('хранит пароль только в виде хэша scrypt', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const user = await ctx.prisma.user.findUnique({ where: { email: 'anna.guscha@mail.ru' } })
    assert.match(user.passwordHash, /^scrypt\$/)
    assert.equal(user.passwordHash.includes('Passw0rdOk1'), false)
  })

  it('преподаватель регистрируется со статусом pending', async () => {
    const res = await ctx.client().post('/api/auth/register', validStudent({ email: 't@mail.ru', role: 'teacher' }))
    assert.equal(res.status, 201)
    assert.equal(res.body.user.role, 'teacher')
    assert.equal(res.body.user.status, 'pending')
  })

  it('возвращает 409 при дубле email (без учёта регистра)', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const res = await ctx.client().post('/api/auth/register', validStudent({ email: 'ANNA.Guscha@Mail.RU' }))
    assert.equal(res.status, 409)
    assert.equal(res.body.error.code, 'EMAIL_TAKEN')
    assert.ok(res.body.error.fields.email)
  })

  it('отклоняет слабые пароли: короткий и без цифры', async () => {
    const short = await ctx.client().post('/api/auth/register', validStudent({ password: 'a1b2' }))
    assert.equal(short.status, 400)
    assert.equal(short.body.error.code, 'VALIDATION_ERROR')
    assert.match(short.body.error.fields.password, /не менее 8/)

    const noDigit = await ctx.client().post('/api/auth/register', validStudent({ password: 'onlyletters' }))
    assert.equal(noDigit.status, 400)
    assert.match(noDigit.body.error.fields.password, /цифру/)
  })

  it('валидирует email, имена и роль; admin через API создать нельзя', async () => {
    const bad = await ctx.client().post('/api/auth/register', {
      firstName: '  ',
      lastName: '',
      email: 'not-an-email',
      password: 'Passw0rdOk1',
      role: 'admin',
    })
    assert.equal(bad.status, 400)
    assert.deepEqual(Object.keys(bad.body.error.fields).sort(), ['email', 'firstName', 'lastName', 'role'])
    assert.equal(await ctx.prisma.user.count(), 0)
  })
})

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    await markVerified()
  })

  it('входит с верными данными (email без учёта регистра)', async () => {
    const res = await ctx.client().post('/api/auth/login', { email: 'Anna.Guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(res.status, 200)
    assert.ok(res.body.accessToken)
    assert.equal(res.body.user.role, 'student')
    assert.ok(refreshCookieOf(res.setCookies))
  })

  it('отклоняет email с пробелами при входе', async () => {
    const res = await ctx.client().post('/api/auth/login', {
      email: ' Anna.Guscha@mail.ru ',
      password: 'Passw0rdOk1',
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.ok(res.body.error.fields.email)
  })

  it('без подтверждения email — 403 EMAIL_NOT_VERIFIED', async () => {
    await ctx.prisma.user.update({
      where: { email: 'anna.guscha@mail.ru' },
      data: { emailVerifiedAt: null },
    })
    const res = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'EMAIL_NOT_VERIFIED')
    assert.equal(res.body.error.message, 'Подтвердите email')
  })

  it('даёт одинаковый ответ для неверного пароля и несуществующего email', async () => {
    const wrongPass = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'WrongPass1' })
    const noUser = await ctx.client().post('/api/auth/login', { email: 'nobody@mail.ru', password: 'WrongPass1' })
    assert.equal(wrongPass.status, 401)
    assert.equal(noUser.status, 401)
    assert.equal(wrongPass.body.error.message, 'Неверный email или пароль')
    assert.deepEqual(wrongPass.body, noUser.body)
  })

  it('блокирует перебор: после 5 неудач — 429 даже с верным паролем', async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'WrongPass1' })
      assert.equal(res.status, 401)
    }
    const locked = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(locked.status, 429)
    assert.equal(locked.body.error.code, 'TOO_MANY_REQUESTS')
    assert.ok(Number(locked.headers.get('retry-after')) > 0)

    // другой email с того же IP не затронут
    const other = await ctx.client().post('/api/auth/login', { email: 'other@mail.ru', password: 'WrongPass1' })
    assert.equal(other.status, 401)
  })

  it('не пускает заблокированного пользователя (403)', async () => {
    await ctx.prisma.user.update({ where: { email: 'anna.guscha@mail.ru' }, data: { isBlocked: true } })
    const res = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'ACCOUNT_BLOCKED')
    assert.equal(refreshCookieOf(res.setCookies), undefined)
  })

  it('remember=true делает cookie долгоживущей, иначе — сессионная', async () => {
    const short = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    const long = await ctx
      .client()
      .post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1', remember: true })
    assert.doesNotMatch(refreshCookieOf(short.setCookies), /Max-Age|Expires/i)
    assert.match(refreshCookieOf(long.setCookies), /Max-Age=2592000/i) // 30 дней
  })

  it('возвращает 400 при пустых полях', async () => {
    const res = await ctx.client().post('/api/auth/login', {})
    assert.equal(res.status, 400)
    assert.ok(res.body.error.fields.email && res.body.error.fields.password)
  })
})

describe('GET /api/auth/me', () => {
  it('без токена — 401', async () => {
    const res = await ctx.client().get('/api/auth/me')
    assert.equal(res.status, 401)
    assert.equal(res.body.error.code, 'UNAUTHORIZED')
  })

  it('с мусорным токеном — 401', async () => {
    const res = await ctx.client().get('/api/auth/me', { token: 'abc.def.ghi' })
    assert.equal(res.status, 401)
  })

  it('с валидным токеном возвращает пользователя', async () => {
    const { client: c, token } = await registerVerified(ctx)
    const res = await c.get('/api/auth/me', { token })
    assert.equal(res.status, 200)
    assert.deepEqual(
      Object.keys(res.body.user).sort(),
      ['avatarUrl', 'createdAt', 'email', 'firstName', 'id', 'lastName', 'middleName', 'role', 'status'],
    )
    assert.equal(res.body.user.firstName, 'Анна')
  })

  it('просроченный токен даёт 401 TOKEN_EXPIRED', async () => {
    const short = await startTestServer({ jwt: { accessTtlSeconds: -10 } })
    try {
      const { token } = await registerVerified(short, { email: 'exp@mail.ru' })
      const res = await short.client().get('/api/auth/me', { token })
      assert.equal(res.status, 401)
      assert.equal(res.body.error.code, 'TOKEN_EXPIRED')
    } finally {
      await short.stop()
    }
  })
})

describe('POST /api/auth/refresh', () => {
  it('ротирует refresh: выдаёт новый, старый повторно использовать нельзя', async () => {
    const { client: c } = await registerVerified(ctx)
    const oldRefresh = c.jar.get('refresh_token')

    const first = await c.post('/api/auth/refresh', undefined)
    assert.equal(first.status, 200)
    assert.ok(first.body.accessToken)
    const newRefresh = c.jar.get('refresh_token')
    assert.notEqual(newRefresh, oldRefresh)

    // «злоумышленник» предъявляет уже использованный токен
    const thief = ctx.client()
    thief.jar.set('refresh_token', oldRefresh)
    const reused = await thief.post('/api/auth/refresh', undefined)
    assert.equal(reused.status, 401)
    assert.equal(reused.body.error.code, 'REFRESH_REUSED')

    // обнаружение кражи отзывает всю сессию — новый токен легитимного клиента тоже недействителен
    const legit = await c.post('/api/auth/refresh', undefined)
    assert.equal(legit.status, 401)
  })

  it('новый access-токен работает', async () => {
    const { client: c } = await registerVerified(ctx)
    const { body } = await c.post('/api/auth/refresh', undefined)
    const me = await c.get('/api/auth/me', { token: body.accessToken })
    assert.equal(me.status, 200)
  })

  it('без cookie — 401', async () => {
    const res = await ctx.client().post('/api/auth/refresh', undefined)
    assert.equal(res.status, 401)
    assert.equal(res.body.error.code, 'REFRESH_INVALID')
  })

  it('в БД хранится только хэш refresh-токена', async () => {
    const { client: c } = await registerVerified(ctx)
    const raw = c.jar.get('refresh_token')
    const rows = await ctx.prisma.refreshToken.findMany()
    assert.equal(rows.length, 1)
    assert.notEqual(rows[0].tokenHash, raw)
    assert.equal(rows[0].tokenHash.length, 64)
  })

  it('не обновляет сессию заблокированного пользователя', async () => {
    const { client: c } = await registerVerified(ctx)
    await ctx.prisma.user.update({ where: { email: 'anna.guscha@mail.ru' }, data: { isBlocked: true } })
    const res = await c.post('/api/auth/refresh', undefined)
    assert.equal(res.status, 401)
    assert.equal(res.body.error.code, 'ACCOUNT_BLOCKED')
  })
})

describe('выход', () => {
  it('logout отзывает refresh и access-токен текущей сессии', async () => {
    const { client: c, token } = await registerVerified(ctx)
    const savedRefresh = c.jar.get('refresh_token')

    const out = await c.post('/api/auth/logout', undefined)
    assert.equal(out.status, 204)
    assert.equal(c.jar.has('refresh_token'), false) // cookie очищена

    const again = ctx.client()
    again.jar.set('refresh_token', savedRefresh)
    assert.equal((await again.post('/api/auth/refresh', undefined)).status, 401)

    const me = await c.get('/api/auth/me', { token })
    assert.equal(me.status, 401)
    assert.equal(me.body.error.code, 'SESSION_REVOKED')
  })

  it('logout без cookie тоже успешен (идемпотентность)', async () => {
    assert.equal((await ctx.client().post('/api/auth/logout', undefined)).status, 204)
  })

  it('logout-all отзывает все сессии пользователя', async () => {
    const { client: a } = await registerVerified(ctx)
    const b = ctx.client()
    const login = await b.post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })

    const out = await b.post('/api/auth/logout-all', undefined, { token: login.body.accessToken })
    assert.equal(out.status, 204)
    assert.equal((await a.post('/api/auth/refresh', undefined)).status, 401)
    assert.equal((await b.get('/api/auth/me', { token: login.body.accessToken })).status, 401)
  })
})

describe('профиль и смена пароля', () => {
  it('PATCH /me обновляет имя и фамилию', async () => {
    const { client: c, token } = await registerVerified(ctx)
    const res = await c.patch('/api/auth/me', { firstName: 'Анастасия', lastName: 'Иванова' }, { token })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.firstName, 'Анастасия')
    assert.equal(res.body.user.lastName, 'Иванова')

    const bad = await c.patch('/api/auth/me', { firstName: '' }, { token })
    assert.equal(bad.status, 400)

    const junk = await c.patch('/api/auth/me', { lastName: '......\\\\' }, { token })
    assert.equal(junk.status, 400)
    assert.match(junk.body.error.fields.lastName, /буквы и дефис/)
  })

  it('смена пароля: неверный текущий — 400, успех — остальные сессии отозваны', async () => {
    const { client: phone } = await registerVerified(ctx)
    const laptop = ctx.client()
    const login = await laptop.post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    const token = login.body.accessToken

    const wrong = await laptop.post('/api/auth/change-password', { currentPassword: 'Nope12345', newPassword: 'NewPassw0rd2' }, { token })
    assert.equal(wrong.status, 400)
    assert.equal(wrong.body.error.code, 'INVALID_CURRENT_PASSWORD')

    const weak = await laptop.post('/api/auth/change-password', { currentPassword: 'Passw0rdOk1', newPassword: 'short' }, { token })
    assert.equal(weak.status, 400)
    assert.ok(weak.body.error.fields.newPassword)

    const ok = await laptop.post('/api/auth/change-password', { currentPassword: 'Passw0rdOk1', newPassword: 'NewPassw0rd2' }, { token })
    assert.equal(ok.status, 200)

    // текущая сессия жива, телефон разлогинен
    assert.equal((await laptop.get('/api/auth/me', { token })).status, 200)
    assert.equal((await laptop.post('/api/auth/refresh', undefined)).status, 200)
    assert.equal((await phone.post('/api/auth/refresh', undefined)).status, 401)

    // старый пароль больше не подходит, новый — подходит
    const oldLogin = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(oldLogin.status, 401)
    const newLogin = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'NewPassw0rd2' })
    assert.equal(newLogin.status, 200)
  })
})

describe('общие свойства API', () => {
  it('ошибки приходят в едином формате', async () => {
    const notFound = await ctx.client().get('/api/unknown')
    assert.equal(notFound.status, 404)
    assert.equal(notFound.body.error.code, 'ROUTE_NOT_FOUND')

    const invalidJson = await ctx.client().post('/api/auth/login', '{"email": ')
    assert.equal(invalidJson.status, 400)
    assert.equal(invalidJson.body.error.code, 'INVALID_JSON')
  })

  it('ограничивает размер тела запроса', async () => {
    const res = await ctx.client().post('/api/auth/login', { email: 'a@b.ru', password: 'x'.repeat(200_000) })
    assert.equal(res.status, 413)
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE')
  })

  it('отвергает запросы с чужого Origin и разрешает origin фронтенда (CORS + credentials)', async () => {
    const evil = await ctx.client().post('/api/auth/login', { email: 'a@b.ru', password: 'x' }, { headers: { origin: 'https://evil.example' } })
    assert.equal(evil.status, 403)
    assert.equal(evil.body.error.code, 'ORIGIN_NOT_ALLOWED')

    const ok = await ctx.client().get('/api/health', { headers: { origin: 'http://localhost:5173' } })
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173')
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true')
  })

  it('health-эндпоинт проверяет БД', async () => {
    const res = await ctx.client().get('/api/health')
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { status: 'ok', db: 'ok' })
  })

  it('пользователь из БД с ролью admin не создаётся через регистрацию, но может войти', async () => {
    await createUserInDb(ctx.prisma, { role: 'admin', email: 'root@mail.ru' })
    const res = await ctx.client().post('/api/auth/login', { email: 'root@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.role, 'admin')
    assert.equal(res.body.user.status, 'active')
  })
})
