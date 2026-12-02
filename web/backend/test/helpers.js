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
      apiRateLimit: { max: 100_000 },
      uploadRateLimit: { max: 100_000 },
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
    app,
    /** Письма, накопленные mailer.outbox в режиме test. */
    get mailer() {
      return app.locals.mailer
    },
    async resetDb() {
      // CASCADE очищает все зависимые таблицы; справочник roles остаётся
      await prisma.$executeRawUnsafe('TRUNCATE "users", "categories", "login_attempts" RESTART IDENTITY CASCADE')
      app.locals.mailer?.outbox?.splice(0)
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
    async request(method, path, { body, token, headers = {}, useCookies = true, raw = false } = {}) {
      const h = { ...headers }
      if (body !== undefined && !raw && !h['content-type'] && !h['Content-Type']) h['content-type'] = 'application/json'
      if (token) h.authorization = `Bearer ${token}`
      if (useCookies && jar.size > 0) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')

      let payload = body
      if (body !== undefined && !raw) {
        payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
      }

      const res = await fetch(baseUrl + path, {
        method,
        headers: h,
        body: payload === undefined ? undefined : payload,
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
  const { emailVerifiedAt, teacherApproved, ...extra } = rest
  return prisma.user.create({
    data: {
      role: { connect: { code: role } },
      email,
      passwordHash: await hashPassword(password),
      firstName: 'Тест',
      lastName: 'Тестов',
      teacherApproved: role === 'teacher' ? Boolean(teacherApproved) : false,
      // по умолчанию подтверждён — иначе loginAs/фикстуры ломаются
      emailVerifiedAt: emailVerifiedAt === undefined ? new Date() : emailVerifiedAt,
      ...extra,
    },
    include: { role: true },
  })
}

/** Достаёт raw-токен подтверждения email из последнего письма outbox. */
export function verificationTokenFromOutbox(mailer) {
  const mail = mailer.outbox.at(-1)
  if (!mail) throw new Error('письмо не попало в outbox')
  const match = /\/verify-email\?token=([^\s]+)/.exec(mail.text)
  if (!match) throw new Error('в письме нет ссылки с token')
  return decodeURIComponent(match[1])
}

/**
 * Регистрация + подтверждение email + вход.
 * Нужна тестам, которые раньше полагались на сессию сразу после /register.
 */
export async function registerVerified(ctx, overrides = {}) {
  const body = validStudent(overrides)
  const client = ctx.client()
  const reg = await client.post('/api/auth/register', body)
  if (reg.status !== 201) {
    throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.body)}`)
  }
  const token = verificationTokenFromOutbox(ctx.mailer)
  const verify = await client.post('/api/auth/verify-email', { token })
  if (verify.status !== 200) {
    throw new Error(`verify failed: ${verify.status} ${JSON.stringify(verify.body)}`)
  }
  const login = await client.post('/api/auth/login', {
    email: body.email,
    password: body.password,
  })
  if (login.status !== 200) {
    throw new Error(`login after verify failed: ${login.status} ${JSON.stringify(login.body)}`)
  }
  return {
    client,
    register: reg,
    verify,
    login,
    token: login.body.accessToken,
    user: login.body.user,
    body: login.body,
  }
}

export const refreshCookieOf = (setCookies) => setCookies.find((c) => c.startsWith('refresh_token='))

// ---------------------------------------------------------------- Данные приложения (курсы, тесты, ДЗ)

export const PASSWORD = 'Passw0rdOk1'
export const b64 = (text) => Buffer.from(text).toString('base64')
export const PDF = b64('%PDF-1.4\n1 0 obj\n<< >>\nendobj\n%%EOF')
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]).toString('base64')

/** Вход по email: возвращает access-токен. */
export async function loginAs(client, email, password = PASSWORD) {
  const res = await client.post('/api/auth/login', { email, password })
  if (res.status !== 200) throw new Error(`Не удалось войти как ${email}: ${res.status}`)
  return res.body.accessToken
}

/**
 * Учебный набор: преподаватель, студент, курс из двух модулей.
 *   модуль 1: урок L1, урок L2, ДЗ H1, тест T1 (2 вопроса: single и multiple, 2 попытки, зачёт 60 %)
 *   модуль 2: урок L3, ДЗ H2
 */
export async function createFixture(prisma, { teacherEmail = 'teacher@test.ru', studentEmail = 'student@test.ru', publish = true } = {}) {
  const teacher = await createUserInDb(prisma, { role: 'teacher', email: teacherEmail, teacherApproved: true })
  const student = await createUserInDb(prisma, { role: 'student', email: studentEmail })
  const category = await prisma.category.create({ data: { name: 'Тестовая категория' } })
  const course = await prisma.course.create({
    data: {
      title: 'Тестовый курс', description: 'Описание тестового курса для проверки API', categoryId: category.id, teacherId: teacher.id,
      status: publish ? 'published' : 'draft', level: 'Средний', durationHours: 30, slug: 'test-course',
    },
  })
  const m1 = await prisma.courseModule.create({ data: { courseId: course.id, title: 'Модуль 1', orderIndex: 1 } })
  const m2 = await prisma.courseModule.create({ data: { courseId: course.id, title: 'Модуль 2', orderIndex: 2 } })
  const lesson = (module, title, orderIndex) =>
    prisma.lesson.create({ data: { courseId: course.id, moduleId: module.id, title, orderIndex, content: `Текст ${title}` } })
  const l1 = await lesson(m1, 'Урок 1', 1)
  const l2 = await lesson(m1, 'Урок 2', 2)
  const hw1 = await prisma.homework.create({ data: { courseId: course.id, moduleId: m1.id, title: 'ДЗ 1', description: 'Сделать', orderIndex: 3, maxScore: 10 } })
  const test = await prisma.test.create({
    data: {
      courseId: course.id, moduleId: m1.id, title: 'Тест 1', orderIndex: 4, maxAttempts: 2, passingScore: 60, timeLimitMin: 20,
      questions: {
        create: [
          {
            text: 'Вопрос 1', questionType: 'single', orderIndex: 1, explanation: 'Пояснение к первому вопросу',
            options: { create: [{ text: 'Верный', isCorrect: true, orderIndex: 1 }, { text: 'Неверный', isCorrect: false, orderIndex: 2 }] },
          },
          {
            text: 'Вопрос 2', questionType: 'multiple', orderIndex: 2, explanation: 'Пояснение ко второму вопросу',
            options: {
              create: [
                { text: 'Верный A', isCorrect: true, orderIndex: 1 },
                { text: 'Верный B', isCorrect: true, orderIndex: 2 },
                { text: 'Неверный C', isCorrect: false, orderIndex: 3 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } },
  })
  const l3 = await lesson(m2, 'Урок 3', 1)
  const hw2 = await prisma.homework.create({ data: { courseId: course.id, moduleId: m2.id, title: 'ДЗ 2', description: 'Сделать ещё', orderIndex: 2, maxScore: 10 } })

  const [q1, q2] = test.questions
  return {
    teacher, student, category, course, m1, m2, l1, l2, l3, hw1, hw2, test, q1, q2,
    /** Верные ответы на оба вопроса. */
    right: [
      { questionId: q1.id, optionIds: [q1.options[0].id] },
      { questionId: q2.id, optionIds: [q2.options[0].id, q2.options[1].id] },
    ],
    /** Неверные ответы на оба вопроса. */
    wrong: [
      { questionId: q1.id, optionIds: [q1.options[1].id] },
      { questionId: q2.id, optionIds: [q2.options[2].id] },
    ],
  }
}

/** Зачисляет студента на курс напрямую в БД (минуя заявку). */
export const enrollInDb = (prisma, courseId, studentId, status = 'active') =>
  prisma.enrollment.create({ data: { courseId, studentId, status } })

/** Проходит тест через API: начинает попытку и завершает её переданными ответами. */
export async function takeTest(client, token, testId, answers) {
  const start = await client.post(`/api/tests/${testId}/attempts`, {}, { token })
  if (start.status !== 200 && start.status !== 201) return { start }
  const attemptId = start.body.attempt.id
  const saved = await client.post(`/api/attempts/${attemptId}/answers`, { answers }, { token })
  const finish = await client.post(`/api/attempts/${attemptId}/finish`, {}, { token })
  return { start, saved, finish, attemptId }
}
