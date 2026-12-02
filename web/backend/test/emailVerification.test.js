// Подтверждение email: письмо при регистрации, verify, resend, блокировка входа.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { startTestServer, validStudent, verificationTokenFromOutbox } from './helpers.js'

let ctx

before(async () => {
  ctx = await startTestServer()
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

describe('подтверждение email', () => {
  it('регистрация создаёт токен (хэш) и письмо со ссылкой /verify-email', async () => {
    const res = await ctx.client().post('/api/auth/register', validStudent())
    assert.equal(res.status, 201)
    assert.match(res.body.message, /проверьте почту/i)

    const rows = await ctx.prisma.emailVerificationToken.findMany()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].tokenHash.length, 64)
    assert.equal(rows[0].usedAt, null)

    const raw = verificationTokenFromOutbox(ctx.mailer)
    assert.notEqual(rows[0].tokenHash, raw)
    assert.equal(ctx.mailer.outbox[0].to, 'anna.guscha@mail.ru')
    assert.ok(ctx.mailer.outbox[0].text.includes('/verify-email?token='))
  })

  it('POST /verify-email: успех, токен погашен, вход разрешён', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const token = verificationTokenFromOutbox(ctx.mailer)

    const beforeLogin = await ctx.client().post('/api/auth/login', {
      email: 'anna.guscha@mail.ru',
      password: 'Passw0rdOk1',
    })
    assert.equal(beforeLogin.status, 403)
    assert.equal(beforeLogin.body.error.code, 'EMAIL_NOT_VERIFIED')

    const verify = await ctx.client().post('/api/auth/verify-email', { token })
    assert.equal(verify.status, 200)
    assert.match(verify.body.message, /подтверждён/i)

    const row = await ctx.prisma.emailVerificationToken.findFirst()
    assert.ok(row.usedAt)
    const user = await ctx.prisma.user.findUnique({ where: { email: 'anna.guscha@mail.ru' } })
    assert.ok(user.emailVerifiedAt)

    const login = await ctx.client().post('/api/auth/login', {
      email: 'anna.guscha@mail.ru',
      password: 'Passw0rdOk1',
    })
    assert.equal(login.status, 200)
    assert.ok(login.body.accessToken)
  })

  it('GET /verify-email?token= тоже подтверждает', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const token = verificationTokenFromOutbox(ctx.mailer)
    const res = await ctx.client().get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
    assert.equal(res.status, 200)
    assert.match(res.body.message, /подтверждён/i)
  })

  it('повторное использование токена — 400', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const token = verificationTokenFromOutbox(ctx.mailer)
    assert.equal((await ctx.client().post('/api/auth/verify-email', { token })).status, 200)

    const again = await ctx.client().post('/api/auth/verify-email', { token })
    assert.equal(again.status, 400)
    assert.equal(again.body.error.code, 'VERIFY_TOKEN_INVALID')
  })

  it('неверный и просроченный токен — 400', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const bad = await ctx.client().post('/api/auth/verify-email', {
      token: crypto.randomBytes(32).toString('base64url'),
    })
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error.code, 'VERIFY_TOKEN_INVALID')

    const token = verificationTokenFromOutbox(ctx.mailer)
    await ctx.prisma.emailVerificationToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    })
    const expired = await ctx.client().post('/api/auth/verify-email', { token })
    assert.equal(expired.status, 400)
    assert.equal(expired.body.error.code, 'VERIFY_TOKEN_INVALID')
  })

  it('resend: для неподтверждённого — новое письмо, старый токен гасится; ответ общий', async () => {
    await ctx.client().post('/api/auth/register', validStudent())
    const first = verificationTokenFromOutbox(ctx.mailer)

    const res = await ctx.client().post('/api/auth/resend-verification', { email: ' Anna.Guscha@mail.ru ' })
    assert.equal(res.status, 200)
    assert.match(res.body.message, /если аккаунт/i)
    assert.equal(JSON.stringify(res.body).includes('token'), false)

    const second = verificationTokenFromOutbox(ctx.mailer)
    assert.notEqual(first, second)

    const rows = await ctx.prisma.emailVerificationToken.findMany({ orderBy: { id: 'asc' } })
    assert.equal(rows.length, 2)
    assert.ok(rows[0].usedAt)
    assert.equal(rows[1].usedAt, null)

    // старый токен больше не работает
    const stale = await ctx.client().post('/api/auth/verify-email', { token: first })
    assert.equal(stale.status, 400)
  })

  it('resend: несуществующий / уже подтверждённый — тот же ответ, без лишнего письма', async () => {
    const nobody = await ctx.client().post('/api/auth/resend-verification', { email: 'nobody@mail.ru' })
    assert.equal(nobody.status, 200)
    assert.match(nobody.body.message, /если аккаунт/i)
    assert.equal(ctx.mailer.outbox.length, 0)

    await ctx.client().post('/api/auth/register', validStudent())
    const token = verificationTokenFromOutbox(ctx.mailer)
    await ctx.client().post('/api/auth/verify-email', { token })
    ctx.mailer.outbox.splice(0)

    const again = await ctx.client().post('/api/auth/resend-verification', { email: 'anna.guscha@mail.ru' })
    assert.equal(again.status, 200)
    assert.match(again.body.message, /если аккаунт/i)
    assert.equal(ctx.mailer.outbox.length, 0)
  })

  it('преподаватель: после verify статус всё ещё pending (нужно одобрение админа)', async () => {
    await ctx.client().post('/api/auth/register', validStudent({ email: 't@mail.ru', role: 'teacher' }))
    const token = verificationTokenFromOutbox(ctx.mailer)
    await ctx.client().post('/api/auth/verify-email', { token })

    const login = await ctx.client().post('/api/auth/login', {
      email: 't@mail.ru',
      password: 'Passw0rdOk1',
    })
    assert.equal(login.status, 200)
    assert.equal(login.body.user.status, 'pending')
  })
})
