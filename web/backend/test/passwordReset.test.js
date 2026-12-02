// Сброс пароля: запрос ссылки, успешный reset, неверный/просроченный токен.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { startTestServer, validStudent } from './helpers.js'

let ctx

function tokenFromOutbox() {
  const mail = ctx.mailer.outbox.at(-1)
  assert.ok(mail, 'письмо не попало в outbox')
  const match = /\/reset-password\?token=([^\s]+)/.exec(mail.text)
  assert.ok(match, 'в письме нет ссылки с token')
  return decodeURIComponent(match[1])
}

before(async () => {
  ctx = await startTestServer()
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

describe('POST /api/auth/forgot-password', () => {
  it('для существующего email — 200, токен в БД (хэш), письмо со ссылкой', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    ctx.mailer.outbox.splice(0)

    const res = await ctx.client().post('/api/auth/forgot-password', { email: ' Anna.Guscha@mail.ru ' })
    assert.equal(res.status, 200)
    assert.match(res.body.message, /если аккаунт/i)
    assert.equal(JSON.stringify(res.body).includes('token'), false)

    const rows = await ctx.prisma.passwordResetToken.findMany()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].usedAt, null)
    assert.ok(rows[0].expiresAt > new Date())
    assert.equal(rows[0].tokenHash.length, 64)

    const raw = tokenFromOutbox()
    assert.notEqual(rows[0].tokenHash, raw)
    assert.ok(ctx.mailer.outbox[0].text.includes('/reset-password?token='))
    assert.equal(ctx.mailer.outbox[0].to, 'anna.guscha@mail.ru')
  })

  it('для несуществующего email — тот же ответ, без токена и письма', async () => {
    const res = await ctx.client().post('/api/auth/forgot-password', { email: 'nobody@mail.ru' })
    assert.equal(res.status, 200)
    assert.match(res.body.message, /если аккаунт/i)
    assert.equal(await ctx.prisma.passwordResetToken.count(), 0)
    assert.equal(ctx.mailer.outbox.length, 0)
  })

  it('невалидный email — 400', async () => {
    const res = await ctx.client().post('/api/auth/forgot-password', { email: 'not-an-email' })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.ok(res.body.error.fields.email)
  })

  it('повторный запрос инвалидирует предыдущий токен', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    ctx.mailer.outbox.splice(0)
    await ctx.client().post('/api/auth/forgot-password', { email: 'anna.guscha@mail.ru' })
    const first = tokenFromOutbox()
    await ctx.client().post('/api/auth/forgot-password', { email: 'anna.guscha@mail.ru' })
    const second = tokenFromOutbox()
    assert.notEqual(first, second)

    const rows = await ctx.prisma.passwordResetToken.findMany({ orderBy: { id: 'asc' } })
    assert.equal(rows.length, 2)
    assert.ok(rows[0].usedAt)
    assert.equal(rows[1].usedAt, null)
  })
})

describe('POST /api/auth/reset-password', () => {
  async function registerAndRequest() {
    await ctx.client().post('/api/auth/register', validStudent())
    await ctx.prisma.user.update({
      where: { email: 'anna.guscha@mail.ru' },
      data: { emailVerifiedAt: new Date() },
    })
    ctx.mailer.outbox.splice(0)
    await ctx.client().post('/api/auth/forgot-password', { email: 'anna.guscha@mail.ru' })
    return tokenFromOutbox()
  }

  it('happy path: меняет пароль, гасит токен, старый пароль не подходит', async () => {
    const token = await registerAndRequest()
    const phone = ctx.client()
    // сессия после регистрации ещё жива у другого клиента
    await phone.post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })

    const res = await ctx.client().post('/api/auth/reset-password', {
      token,
      password: 'NewPassw0rd2',
    })
    assert.equal(res.status, 200)
    assert.match(res.body.message, /пароль обновлён/i)

    const row = await ctx.prisma.passwordResetToken.findFirst()
    assert.ok(row.usedAt)

    const oldLogin = await ctx.client().post('/api/auth/login', {
      email: 'anna.guscha@mail.ru',
      password: 'Passw0rdOk1',
    })
    assert.equal(oldLogin.status, 401)

    const newLogin = await ctx.client().post('/api/auth/login', {
      email: 'anna.guscha@mail.ru',
      password: 'NewPassw0rd2',
    })
    assert.equal(newLogin.status, 200)

    // старые сессии отозваны
    assert.equal((await phone.post('/api/auth/refresh', undefined)).status, 401)
  })

  it('повторное использование того же токена — 400', async () => {
    const token = await registerAndRequest()
    const ok = await ctx.client().post('/api/auth/reset-password', { token, password: 'NewPassw0rd2' })
    assert.equal(ok.status, 200)

    const again = await ctx.client().post('/api/auth/reset-password', { token, password: 'AnotherPass3' })
    assert.equal(again.status, 400)
    assert.equal(again.body.error.code, 'RESET_TOKEN_INVALID')
  })

  it('неверный токен — 400', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    await ctx.prisma.user.update({
      where: { email: 'anna.guscha@mail.ru' },
      data: { emailVerifiedAt: new Date() },
    })
    const res = await ctx.client().post('/api/auth/reset-password', {
      token: crypto.randomBytes(32).toString('base64url'),
      password: 'NewPassw0rd2',
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'RESET_TOKEN_INVALID')
  })

  it('просроченный токен — 400', async () => {
    const token = await registerAndRequest()
    await ctx.prisma.passwordResetToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    })

    const res = await ctx.client().post('/api/auth/reset-password', {
      token,
      password: 'NewPassw0rd2',
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'RESET_TOKEN_INVALID')

    // пароль не изменился
    const login = await ctx.client().post('/api/auth/login', {
      email: 'anna.guscha@mail.ru',
      password: 'Passw0rdOk1',
    })
    assert.equal(login.status, 200)
  })

  it('слабый пароль — 400 без погашения токена', async () => {
    const token = await registerAndRequest()
    const res = await ctx.client().post('/api/auth/reset-password', {
      token,
      password: 'short',
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.ok(res.body.error.fields.password)

    const row = await ctx.prisma.passwordResetToken.findFirst()
    assert.equal(row.usedAt, null)
  })
})
