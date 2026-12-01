// Общие помощники для тестов: сервер на случайном порту, HTTP-клиент с cookie, очистка БД.
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { hashPassword } from '../src/services/password.js'
import { DEFAULT_TEST_DB_URL } from '../scripts/test-db-url.js'

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DB_URL

export async function startTestServer(deep = {}) {
  const config = loadConfig({
    nodeEnv: 'test',
    frontendOrigins: 'http://localhost:5173',
    deep: {
      jwt: { accessSecret: 'test-access-secret-'.padEnd(40, 'x') },
      refresh: { secret: 'test-refresh-secret-'.padEnd(40, 'y') },
      authRateLimit: { max: 100_000 },
      ...deep,
    },
  })
  const prisma = new PrismaClient({ datasourceUrl: TEST_DB_URL })
  const app = createApp({ prisma, config })
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  return {
    prisma,
    config,
    baseUrl,
    async resetDb() {
      // CASCADE очищает все зависимые таблицы; справочник roles остаётся
      await prisma.$executeRawUnsafe('TRUNCATE "users", "categories", "login_attempts" RESTART IDENTITY CASCADE')
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve))
      await prisma.$disconnect()
    },
    /** Создаёт «клиента» с собственным cookie-хранилищем (как отдельный браузер). */
    client() {
      return createClient(baseUrl)
    },
  }
}

function createClient(baseUrl) {
  const jar = new Map()
  const client = {
    jar,
    /** Низкоуровневый запрос. Возвращает { status, body, headers, setCookies }. */
    async request(method, path, { body, token, headers = {}, useCookies = true } = {}) {
      const h = { ...headers }
      if (body !== undefined) h['content-type'] = 'application/json'
      if (token) h.authorization = `Bearer ${token}`
      if (useCookies && jar.size > 0) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')

      const res = await fetch(baseUrl + path, {
        method,
        headers: h,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      })
      const setCookies = res.headers.getSetCookie()
      for (const line of setCookies) {
        const [pair] = line.split(';')
        const idx = pair.indexOf('=')
        const name = pair.slice(0, idx)
        const value = pair.slice(idx + 1)
        if (value === '' || /expires=thu, 01 jan 1970/i.test(line)) jar.delete(name)
        else jar.set(name, value)
      }
      const text = await res.text()
      let json = null
      try {
        json = text ? JSON.parse(text) : null
      } catch {
        /* не JSON */
      }
      return { status: res.status, body: json, headers: res.headers, setCookies }
    },
    get: (path, opts) => client.request('GET', path, opts),
    post: (path, body, opts) => client.request('POST', path, { ...opts, body }),
    patch: (path, body, opts) => client.request('PATCH', path, { ...opts, body }),
    put: (path, body, opts) => client.request('PUT', path, { ...opts, body }),
    delete: (path, opts) => client.request('DELETE', path, opts),
  }
  return client
}

export const validStudent = (overrides = {}) => ({
  firstName: 'Анна',
  lastName: 'Гуща',
  email: 'anna.guscha@mail.ru',
  password: 'Passw0rdOk1',
  role: 'student',
  ...overrides,
})

/** Создаёт пользователя напрямую в БД (минуя API) — для админов и заблокированных. */
export async function createUserInDb(prisma, { role = 'student', email, password = 'Passw0rdOk1', ...rest }) {
  return prisma.user.create({
    data: {
      role: { connect: { code: role } },
      email,
      passwordHash: await hashPassword(password),
      firstName: 'Тест',
      lastName: 'Тестов',
      teacherApproved: role === 'teacher' ? Boolean(rest.teacherApproved) : false,
      ...rest,
    },
    include: { role: true },
  })
}

export const refreshCookieOf = (setCookies) => setCookies.find((c) => c.startsWith('refresh_token='))
