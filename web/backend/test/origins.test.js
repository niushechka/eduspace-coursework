// Тесты списка разрешённых origin (FRONTEND_ORIGIN через запятую): CORS и проверка Origin.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { loadConfig } from '../src/config.js'
import { startTestServer } from './helpers.js'

describe('FRONTEND_ORIGIN: список через запятую', () => {
  it('разбирает список, обрезает пробелы и завершающий слэш', () => {
    const config = loadConfig({
      nodeEnv: 'test',
      frontendOrigins: ' http://localhost:8080 , http://localhost:5173/ ,, ',
    })
    assert.deepEqual(config.frontendOrigins, ['http://localhost:8080', 'http://localhost:5173'])
  })

  describe('на сервере', () => {
    let ctx
    before(async () => {
      ctx = await startTestServer({ frontendOrigins: ['http://localhost:8080', 'http://localhost:5173'] })
    })
    after(() => ctx.stop())

    it('разрешает оба origin из списка (CORS + credentials) и отклоняет чужой', async () => {
      for (const origin of ['http://localhost:8080', 'http://localhost:5173']) {
        const res = await ctx.client().get('/api/health', { headers: { origin } })
        assert.equal(res.status, 200)
        assert.equal(res.headers.get('access-control-allow-origin'), origin)
        assert.equal(res.headers.get('access-control-allow-credentials'), 'true')

        // POST с таким Origin проходит проверку (до валидации тела — 400, а не 403)
        const post = await ctx.client().post('/api/auth/login', {}, { headers: { origin } })
        assert.equal(post.status, 400)
      }
      const evil = await ctx.client().post('/api/auth/login', {}, { headers: { origin: 'http://localhost:3000' } })
      assert.equal(evil.status, 403)
      assert.equal(evil.body.error.code, 'ORIGIN_NOT_ALLOWED')
    })
  })
})
