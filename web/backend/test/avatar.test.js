// Тесты фото профиля: загрузка, валидация, удаление, avatarUrl в /me и в списках.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createUserInDb, startTestServer, validStudent } from './helpers.js'

let ctx

before(async () => {
  ctx = await startTestServer()
})
after(() => ctx.stop())
beforeEach(() => ctx.resetDb())

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
const WEBP_HEAD = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')])

const fake = (head, size = 200) => Buffer.concat([head, Buffer.alloc(size, 7)])
const dataUrl = (buf, mime) => `data:${mime};base64,${buf.toString('base64')}`

async function login() {
  const c = ctx.client()
  const res = await c.post('/api/auth/register', validStudent())
  return { c, token: res.body.accessToken, user: res.body.user }
}

describe('PUT /api/auth/me/avatar', () => {
  it('принимает валидный PNG, JPEG и WebP и возвращает avatarUrl', async () => {
    const { c, token } = await login()
    for (const [head, mime] of [
      [PNG_HEAD, 'image/png'],
      [JPEG_HEAD, 'image/jpeg'],
      [WEBP_HEAD, 'image/webp'],
    ]) {
      const url = dataUrl(fake(head), mime)
      const res = await c.put('/api/auth/me/avatar', { image: url }, { token })
      assert.equal(res.status, 200)
      assert.equal(res.body.user.avatarUrl, url)
    }
  })

  it('avatarUrl возвращается в /me, login и refresh; до загрузки — null', async () => {
    const { c, token } = await login()
    assert.equal((await c.get('/api/auth/me', { token })).body.user.avatarUrl, null)

    const url = dataUrl(fake(PNG_HEAD), 'image/png')
    await c.put('/api/auth/me/avatar', { image: url }, { token })
    assert.equal((await c.get('/api/auth/me', { token })).body.user.avatarUrl, url)

    const login2 = await ctx.client().post('/api/auth/login', { email: 'anna.guscha@mail.ru', password: 'Passw0rdOk1' })
    assert.equal(login2.body.user.avatarUrl, url)
    const refreshed = await c.post('/api/auth/refresh')
    assert.equal(refreshed.body.user.avatarUrl, url)
  })

  it('PATCH /me (имя) не стирает фото и возвращает avatarUrl', async () => {
    const { c, token } = await login()
    const url = dataUrl(fake(JPEG_HEAD), 'image/jpeg')
    await c.put('/api/auth/me/avatar', { image: url }, { token })
    const res = await c.patch('/api/auth/me', { firstName: 'Мария' }, { token })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.avatarUrl, url)
  })

  it('401 без авторизации', async () => {
    const res = await ctx.client().put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), 'image/png') })
    assert.equal(res.status, 401)
  })

  it('отклоняет недопустимый заявленный тип (gif, svg)', async () => {
    const { c, token } = await login()
    for (const mime of ['image/gif', 'image/svg+xml']) {
      const res = await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), mime) }, { token })
      assert.equal(res.status, 400, mime)
      assert.equal(res.body.error.code, 'INVALID_AVATAR')
    }
  })

  it('не доверяет заявленному mime: текст/HTML под видом png отклоняется по сигнатуре', async () => {
    const { c, token } = await login()
    const res = await c.put(
      '/api/auth/me/avatar',
      { image: dataUrl(Buffer.from('<script>alert(1)</script>'), 'image/png') },
      { token },
    )
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'INVALID_AVATAR')
    assert.equal((await c.get('/api/auth/me', { token })).body.user.avatarUrl, null)
  })

  it('сохраняет реальный тип по сигнатуре, если заявлен другой допустимый', async () => {
    const { c, token } = await login()
    const res = await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), 'image/jpeg') }, { token })
    assert.equal(res.status, 200)
    assert.match(res.body.user.avatarUrl, /^data:image\/png;base64,/)
  })

  it('отклоняет некорректный base64 и не data URL', async () => {
    const { c, token } = await login()
    for (const image of ['data:image/png;base64,@@@@', 'data:image/png;base64,abc', 'просто текст', '', 42, null]) {
      const res = await c.put('/api/auth/me/avatar', { image }, { token })
      assert.equal(res.status, 400, String(image))
    }
    assert.equal((await c.put('/api/auth/me/avatar', {}, { token })).status, 400)
  })

  it('413 при размере больше 300 КБ после декодирования', async () => {
    const { c, token } = await login()
    const res = await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD, 301 * 1024), 'image/png') }, { token })
    assert.equal(res.status, 413)
    assert.equal(res.body.error.code, 'AVATAR_TOO_LARGE')
  })

  it('принимает файл ровно на границе 300 КБ', async () => {
    const { c, token } = await login()
    const buf = fake(PNG_HEAD, 300 * 1024 - PNG_HEAD.length)
    const res = await c.put('/api/auth/me/avatar', { image: dataUrl(buf, 'image/png') }, { token })
    assert.equal(res.status, 200)
  })

  it('413 при теле больше лимита маршрута (1 МБ)', async () => {
    const { c, token } = await login()
    const res = await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD, 1.2 * 1024 * 1024), 'image/png') }, { token })
    assert.equal(res.status, 413)
  })

  it('глобальный лимит тела не увеличен: другие маршруты по-прежнему режут >100 КБ', async () => {
    const { c, token } = await login()
    const res = await c.patch('/api/auth/me', { firstName: 'а'.repeat(150 * 1024) }, { token })
    assert.equal(res.status, 413)
  })

  it('проверяет Origin как остальные мутирующие запросы', async () => {
    const { c, token } = await login()
    const res = await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), 'image/png') }, {
      token,
      headers: { origin: 'https://evil.example' },
    })
    assert.equal(res.status, 403)
  })
})

describe('DELETE /api/auth/me/avatar', () => {
  it('удаляет фото: avatarUrl становится null', async () => {
    const { c, token } = await login()
    await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), 'image/png') }, { token })
    const res = await c.delete('/api/auth/me/avatar', { token })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.avatarUrl, null)
    assert.equal((await c.get('/api/auth/me', { token })).body.user.avatarUrl, null)
    const row = await ctx.prisma.user.findUnique({ where: { email: 'anna.guscha@mail.ru' } })
    assert.equal(row.avatar, null)
  })

  it('401 без авторизации', async () => {
    assert.equal((await ctx.client().delete('/api/auth/me/avatar')).status, 401)
  })
})

describe('аватары в списках', () => {
  it('админский список пользователей не содержит фото', async () => {
    const { c, token } = await login()
    await c.put('/api/auth/me/avatar', { image: dataUrl(fake(PNG_HEAD), 'image/png') }, { token })
    await createUserInDb(ctx.prisma, { role: 'admin', email: 'admin@mail.ru' })
    const admin = ctx.client()
    const { body } = await admin.post('/api/auth/login', { email: 'admin@mail.ru', password: 'Passw0rdOk1' })
    const res = await admin.get('/api/admin/users', { token: body.accessToken })
    assert.equal(res.status, 200)
    assert.ok(res.body.items.length >= 2)
    assert.equal(JSON.stringify(res.body).includes('data:image'), false)
    assert.equal(res.body.items.some((u) => 'avatarUrl' in u), false)
  })
})
