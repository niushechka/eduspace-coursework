// Начальные данные EduSpace.
//   Всегда:           роли и базовые категории курсов (справочники).
//   Демо-режим:       всё, что раньше жило в моках фронтенда — пользователи, категории, курсы с модулями,
//                     уроками, ДЗ и тестами, записи студентов, прогресс, попытки и ответы, сдачи работ с файлами,
//                     сертификаты, уведомления (см. seed-data.js — откуда что перенесено).
//
// Демо-данные создаются, если NODE_ENV != production ИЛИ явно задан SEED_DEMO=true
// (в production-контейнере демо-пользователи с паролем «password» без флага НЕ создаются).
//
//   npm run seed                   -> prisma db seed (идемпотентно: недостающее добавляется, существующее не трогается)
//   node prisma/seed.js --if-empty -> только если в БД ещё нет пользователей (так зовёт entrypoint при SEED=auto)
//   node prisma/seed.js --reset    -> (или SEED_RESET=true) демо-курсы пересоздаются заново: прогресс студентов в них стирается
import { pathToFileURL } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { DEFAULT_ANSWER_FORMATS } from '../src/services/answerFormats.js'
import { hashPassword } from '../src/services/password.js'
import * as D from './seed-data.js'

// Пароль всех демо-учёток (только для разработки!). Можно переопределить SEED_DEMO_PASSWORD.
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'password'

const DAY = 86_400_000
const daysAgo = (n) => new Date(Date.now() - n * DAY)
const hoursAgo = (n) => new Date(Date.now() - n * 3_600_000)
/** «2026-11-28T18:40» → дата по московскому времени. */
const at = (local) => new Date(local.length === 16 ? `${local}:00+03:00` : local)

/** Демо-данные разрешены вне production, а в production — только при SEED_DEMO=true. */
export function isDemoAllowed(env = process.env) {
  return env.NODE_ENV !== 'production' || env.SEED_DEMO === 'true'
}

// ---------------------------------------------------------------- Попытки тестов
// Попытки строятся детерминированно по студенту и тесту (как data/teacherAttempts.js):
// итог ЛУЧШЕЙ попытки равен оценке студента в журнале, поэтому журнал и разбор по вопросам не расходятся.

function hashString(text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}
const pad2 = (value) => String(value).padStart(2, '0')

function attemptWhen(seed, shiftDays) {
  const day = 5 + (hashString(`${seed}:day`) % 18) + shiftDays
  const date = new Date(Date.UTC(2026, 10, Math.min(day, 30)))
  const hour = 9 + (hashString(`${seed}:hour`) % 13)
  const minute = hashString(`${seed}:min`) % 60
  return at(`${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}T${pad2(hour)}:${pad2(minute)}`)
}

const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id))

function wrongSelection(question, seed) {
  const rights = question.options.filter((o) => o.correct).map((o) => o.id)
  const wrongs = question.options.filter((o) => !o.correct).map((o) => o.id)
  const roll = hashString(seed)
  if (question.kind === 'multiple' && rights.length > 1) {
    if (roll % 2 === 0 || wrongs.length === 0) return rights.slice(0, -1)
    return [...rights, wrongs[roll % wrongs.length]]
  }
  return wrongs.length ? [wrongs[roll % wrongs.length]] : []
}

function attemptsCount(test, studentKey, score) {
  const total = test.questions.length
  const limit = Math.max(1, Number(test.maxAttempts) || 1)
  if (score >= total) return 1
  if (score < test.passScore) return Math.min(2, limit)
  return hashString(`${studentKey}:${test.id}:retry`) % 4 === 0 ? Math.min(2, limit) : 1
}

/** Попытки студента по тесту: [{ n, startedAt, durationSec, correct, total, passed, answers: [{ questionId, selected, correct, timeSec }] }]. */
function buildTestAttempts(test, studentKey, score) {
  const total = test.questions.length
  if (score === null || score === undefined || total === 0) return []
  const best = Math.max(0, Math.min(total, Math.round(score)))
  const count = attemptsCount(test, studentKey, best)
  const order = test.questions
    .map((question) => ({ question, rank: hashString(`${studentKey}:${test.id}:${question.id}:rank`) }))
    .sort((left, right) => left.rank - right.rank)
    .map((entry) => entry.question.id)

  const baseSeed = `${studentKey}:${test.id}`
  const attempts = []
  for (let index = 0; index < count; index += 1) {
    const n = index + 1
    const correct = Math.max(0, best - (count - n))
    const wrongIds = new Set(order.slice(0, total - correct))
    const seed = `${baseSeed}:${n}`
    const answers = test.questions.map((question) => {
      const rights = question.options.filter((o) => o.correct).map((o) => o.id)
      const isWrong = wrongIds.has(question.id)
      const selected = isWrong ? wrongSelection(question, `${seed}:${question.id}`) : rights
      return {
        questionId: question.id,
        selected,
        correct: sameSet(selected, rights),
        timeSec: 20 + (hashString(`${seed}:${question.id}:t`) % 90) + (isWrong ? 15 : 0),
      }
    })
    const limitSec = (Number(test.timeLimitMin) || 20) * 60
    const spent = answers.reduce((sum, answer) => sum + answer.timeSec, 0)
    const scale = spent > limitSec * 0.95 ? (limitSec * 0.95) / spent : 1
    const scaled = answers.map((answer) => ({ ...answer, timeSec: Math.max(3, Math.round(answer.timeSec * scale)) }))
    attempts.push({
      n,
      startedAt: attemptWhen(baseSeed, index * (1 + (hashString(`${baseSeed}:gap`) % 3))),
      durationSec: scaled.reduce((sum, answer) => sum + answer.timeSec, 0) + (hashString(`${seed}:over`) % 15),
      correct,
      total,
      passed: correct >= test.passScore,
      answers: scaled,
    })
  }
  return attempts
}

// ---------------------------------------------------------------- Файлы-образцы

/** Минимальный корректный PDF (одна страница): содержимое демо-файла не важно, важно, чтобы он открывался. */
function minimalPdf(title) {
  const text = `EduSpace demo attachment: ${title.replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '')}`
  const stream = `BT /F1 14 Tf 40 760 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((obj, i) => {
    offsets.push(body.length)
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

const EMPTY_ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)])
const MIME = { pdf: 'application/pdf', zip: 'application/zip', fig: 'application/zip', py: 'text/plain', sql: 'text/plain', txt: 'text/plain' }

function sampleFile(name, text) {
  const ext = name.split('.').pop().toLowerCase()
  const data = ext === 'pdf' ? minimalPdf(name) : ['zip', 'fig', 'sketch'].includes(ext) ? EMPTY_ZIP : Buffer.from(text ?? 'Демонстрационный файл EduSpace', 'utf8')
  return { name, size: data.length, mimeType: MIME[ext] ?? 'application/octet-stream', data }
}

// ---------------------------------------------------------------- Основной сид

export async function runSeed(prisma, { log = console.log, demo = isDemoAllowed(), reset = process.env.SEED_RESET === 'true' } = {}) {
  // --- Справочники (идемпотентно)
  const roles = {}
  for (const r of D.ROLES) {
    roles[r.code] = await prisma.role.upsert({ where: { code: r.code }, update: { name: r.name }, create: r })
  }
  for (const c of D.BASE_CATEGORIES) {
    await prisma.category.upsert({ where: { name: c.name }, update: {}, create: c })
  }
  log('Роли и категории курсов созданы.')

  if (!demo) {
    log('Демо-пользователи и демо-курсы пропущены (production без SEED_DEMO=true).')
    return
  }

  // --- Категории демо-режима
  const categories = {}
  for (const c of D.DEMO_CATEGORIES) {
    categories[c.name] = await prisma.category.upsert({ where: { name: c.name }, update: { description: c.description || null }, create: { name: c.name, description: c.description || null } })
  }

  // --- Пользователи (существующие не трогаем)
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const users = {}
  for (const [key, u] of Object.entries(D.USERS)) {
    users[key] =
      (await prisma.user.findUnique({ where: { email: u.email } })) ??
      (await prisma.user.create({
        data: {
          roleId: roles[u.role].id,
          email: u.email,
          passwordHash,
          lastName: u.last,
          firstName: u.first,
          middleName: u.middle,
          teacherApproved: u.approved ?? false,
          isBlocked: u.blocked ?? false,
          // сид-пользователи уже «подтверждены», чтобы демо-вход и тесты не ломались
          emailVerifiedAt: at(`${u.registered}T10:00:00+03:00`),
          createdAt: at(`${u.registered}T10:00:00+03:00`),
        },
      }))
  }

  await removeLegacyDemo(prisma, log)

  // Курсы: при --reset/SEED_RESET пересоздаём весь каталог; иначе убираем только slug вне сида.
  const keepSlugs = D.COURSES.map((c) => c.slug)
  if (reset) {
    const n = await prisma.course.deleteMany({})
    log(`Сброс демо-каталога: удалено курсов — ${n.count}.`)
  } else {
    const stale = await prisma.course.findMany({
      where: { OR: [{ slug: { notIn: keepSlugs } }, { slug: null }] },
      select: { id: true, slug: true, title: true },
    })
    if (stale.length > 0) {
      await prisma.course.deleteMany({ where: { id: { in: stale.map((c) => c.id) } } })
      log(`Удалены устаревшие курсы: ${stale.map((c) => c.slug || c.title).join(', ')}`)
    }
  }

  // --- Курсы и всё, что к ним относится
  const created = {}
  for (const c of D.COURSES) {
    const existing = await prisma.course.findFirst({
      where: { OR: [{ slug: c.slug }, { title: c.title, teacherId: users[c.teacher].id }] },
      include: { _count: { select: { modules: true } } },
    })
    if (existing && !reset && existing.slug === c.slug && existing._count.modules > 0) {
      // Раньше сид полностью пропускал существующий курс — после миграции с DEFAULT 0
      // duration_hours так и оставался 0. Обновляем метаданные без сброса прогресса.
      const teacherId = users[c.teacher].id
      if (
        existing.durationHours !== c.hours
        || existing.level !== c.level
        || existing.cover !== c.cover
        || existing.teacherId !== teacherId
      ) {
        await prisma.course.update({
          where: { id: existing.id },
          data: { durationHours: c.hours, level: c.level, cover: c.cover, teacherId },
        })
      }
      continue
    }
    // курс старого формата (без модулей/ссылки) или принудительный сброс — пересоздаём
    if (existing) await prisma.course.delete({ where: { id: existing.id } })
    created[c.slug] = await createCourse(prisma, c, { users, categories })
  }
  const slugs = Object.keys(created)
  if (slugs.length === 0) {
    log('Все демо-курсы уже существуют — демо-контент не пересоздаётся.')
  } else {
    await seedStudentState(prisma, created, users)
    log(`Созданы курсы: ${slugs.join(', ')} (модули, уроки, ДЗ, тесты, записи, прогресс, попытки, работы, сертификаты).`)
  }

  if ((await prisma.notification.count()) === 0) {
    await prisma.notification.createMany({
      data: D.NOTIFICATIONS.map(([key, kind, title, hours, link, read]) => ({
        userId: users[key].id, kind, title, link,
        createdAt: hoursAgo(hours),
        readAt: read ? hoursAgo(hours - 1) : null,
      })),
    })
    log('Уведомления созданы.')
  }

  log('')
  log(`Демо-учётки (пароль у всех: ${DEMO_PASSWORD} — только для разработки):`)
  log('  студент        anna.guscha@mail.ru               Гуща Анна Юрьевна')
  log('  преподаватель  viktoria.kantarovich@mail.ru      Кантарович Виктория Сергеевна (одобрена, курсы по дизайну)')
  log('  администратор  vladimir.smelov@mail.ru           Смелов Владимир Владиславович')
  log('  на проверке    sergey.gromov@mail.ru             преподаватель, status: pending')
}

/** Удаляет демо-данные прошлой версии сида (курсы вымышленных преподавателей и «Мотион-дизайн»). */
async function removeLegacyDemo(prisma, log) {
  const legacyUsers = await prisma.user.findMany({ where: { email: { in: D.LEGACY_DEMO_TEACHER_EMAILS } }, select: { id: true } })
  if (legacyUsers.length > 0) {
    await prisma.course.deleteMany({ where: { teacherId: { in: legacyUsers.map((u) => u.id) } } })
    await prisma.user.deleteMany({ where: { id: { in: legacyUsers.map((u) => u.id) } } })
    log('Удалены демо-данные прошлой версии сида.')
  }
  for (const { title, teacher } of D.LEGACY_DEMO_COURSES) {
    await prisma.course.deleteMany({ where: { title, slug: null, teacher: { email: teacher } } })
  }
}

// ---------------------------------------------------------------- Создание курса

async function createCourse(prisma, c, { users, categories }) {
  const course = await prisma.course.create({
    data: {
      slug: c.slug,
      title: c.title,
      description: c.description,
      categoryId: categories[c.cat].id,
      teacherId: users[c.teacher].id,
      level: c.level,
      durationHours: c.hours,
      cover: c.cover,
      status: c.status ?? 'published',
      isBlocked: Boolean(c.blocked),
      blockReason: c.blockReason ?? null,
      complaintsCount: c.complaints ?? 0,
      complaintNote: c.complaintNote ?? null,
    },
  })

  // reg: соответствие идентификаторов из моков и строк БД
  const reg = { slug: c.slug, course, items: {}, order: [], questions: {}, specs: {} }
  for (const [mi, m] of c.modules.entries()) {
    const module = await prisma.courseModule.create({ data: { courseId: course.id, title: m.title, orderIndex: mi + 1 } })
    let order = 0
    for (const item of m.items) {
      order += 1
      const base = { courseId: course.id, moduleId: module.id, orderIndex: order }
      if (item.type === 'lesson') {
        const row = await prisma.lesson.create({
          data: { ...base, title: item.title, content: D.lessonContent(c.slug, item), durationMin: item.minutes ?? 15 },
        })
        reg.items[item.id] = { type: 'lesson', id: row.id }
      } else if (item.type === 'homework') {
        const def = D.HOMEWORK_DEFS[`${c.slug}/${item.id}`]
        const row = await prisma.homework.create({
          data: {
            ...base,
            title: item.title,
            description: item.description ?? def?.description ?? 'Описание задания появится позже.',
            deadline: def ? new Date(def.due) : item.due ? at(`${item.due}T23:59:00+03:00`) : null,
            maxScore: item.max ?? def?.max ?? 10,
            requirements: def?.requirements ?? [],
            accept: def ? def.accept.map((e) => e.replace(/^\./, '')) : [],
            answerFormats: DEFAULT_ANSWER_FORMATS, // как раньше: студент может прислать и текст, и файлы любой категории
          },
        })
        reg.items[item.id] = { type: 'homework', id: row.id, maxScore: row.maxScore }
      } else {
        const spec = {
          id: item.id,
          title: item.title,
          passScore: item.passScore ?? 0,
          questions: item.questions ?? [],
          timeLimitMin: item.timeLimitMin ?? 20,
          maxAttempts: item.maxAttempts ?? 3,
        }
        const total = spec.questions.length
        const row = await prisma.test.create({
          data: {
            ...base,
            title: spec.title,
            description: item.description,
            timeLimitMin: spec.timeLimitMin,
            maxAttempts: spec.maxAttempts,
            // проходной балл в БД — проценты; в моках — число верных ответов
            passingScore: total > 0 && spec.passScore > 0 ? Math.round((spec.passScore / total) * 100) : 60,
            showExplanations: true,
            questions: {
              create: spec.questions.map((q, qi) => ({
                text: q.text,
                questionType: q.kind,
                points: 1,
                orderIndex: qi + 1,
                explanation: q.explain || null,
                options: { create: q.options.map((o, oi) => ({ text: o.text, isCorrect: o.correct, orderIndex: oi + 1 })) },
              })),
            },
          },
          include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } },
        })
        spec.passScore = spec.passScore || Math.max(1, Math.round(total * 0.6))
        reg.specs[item.id] = spec
        reg.items[item.id] = { type: 'test', id: row.id, questionsCount: total }
        row.questions.forEach((q, qi) => {
          reg.questions[spec.questions[qi].id] = { id: q.id, options: Object.fromEntries(q.options.map((o, oi) => [spec.questions[qi].options[oi].id, o.id])) }
        })
      }
      reg.order.push({ ...item, mockId: item.id })
    }
  }
  return reg
}

// ---------------------------------------------------------------- Записи, прогресс, оценки, работы

async function seedStudentState(prisma, created, users) {
  const enroll = async (reg, userKey, status, createdAt = daysAgo(30)) =>
    prisma.enrollment.create({ data: { courseId: reg.course.id, studentId: users[userKey].id, status, createdAt } })

  const lessonsOf = (reg) => reg.order.filter((i) => i.type === 'lesson')

  const markLessons = (reg, userKey, mockIds, whenOf) =>
    prisma.lessonProgress.createMany({
      data: mockIds.map((mockId, i) => ({ lessonId: reg.items[mockId].id, studentId: users[userKey].id, completedAt: whenOf(i, mockIds.length) })),
      skipDuplicates: true,
    })

  const addAttempt = async (reg, testMockId, userKey, a) => {
    const test = reg.items[testMockId]
    const questionTimes = {}
    const answers = (a.answers ?? []).flatMap((ans) => {
      const q = reg.questions[ans.questionId]
      if (ans.timeSec !== undefined) questionTimes[q.id] = ans.timeSec
      return ans.selected.map((mockOption) => ({ questionId: q.id, optionId: q.options[mockOption] }))
    })
    await prisma.testAttempt.create({
      data: {
        testId: test.id,
        studentId: users[userKey].id,
        attemptNumber: a.n,
        startedAt: a.startedAt,
        finishedAt: new Date(a.startedAt.getTime() + a.durationSec * 1000),
        status: 'finished',
        score: a.total ? Math.round((a.correct / a.total) * 100) : 0,
        correctCount: a.correct,
        totalCount: a.total,
        passed: a.passed,
        questionTimes: Object.keys(questionTimes).length ? questionTimes : undefined,
        answers: { create: answers },
      },
    })
  }

  const addSubmission = async (reg, hwMockId, userKey, s) => {
    const hw = reg.items[hwMockId]
    const file = s.file ?? D.SAMPLE_FILES[hwMockId] ?? { name: 'work.zip' }
    const submission = await prisma.submission.create({
      data: {
        homeworkId: hw.id,
        studentId: users[userKey].id,
        attempt: s.n,
        content: s.note || null,
        status: s.status,
        grade: s.grade ?? null,
        teacherComment: s.feedback || null,
        submittedAt: s.sentAt,
        gradedAt: s.status === 'submitted' ? null : new Date(s.sentAt.getTime() + 20 * 3_600_000),
      },
    })
    if (s.withFile !== false) {
      await prisma.attachment.create({
        data: { homeworkId: hw.id, submissionId: submission.id, uploadedById: users[userKey].id, ...sampleFile(file.name, D.SAMPLE_FILES[hwMockId]?.text), createdAt: s.sentAt },
      })
    }
  }

  const statusOf = { review: 'submitted', accepted: 'graded', rework: 'needs_revision' }
  const done = new Set() // «курс:студент:ДЗ» — для которых работа уже создана явно

  // --- Явно заданные сдачи (работы на проверке, оценённые, попытки студентки Анны)
  for (const [slug, hwId, student, sentAt, n, status, grade, note, feedback, previous = [], file] of D.SUBMISSIONS) {
    const reg = created[slug]
    if (!reg) continue
    for (const p of previous) {
      await addSubmission(reg, hwId, student, { n: p.n, note: '', status: 'needs_revision', grade: p.grade, feedback: p.feedback, sentAt: at(p.date), withFile: false })
    }
    await addSubmission(reg, hwId, student, { n, note, status: statusOf[status], grade, feedback, sentAt: at(sentAt), file })
    done.add(`${slug}:${student}:${hwId}`)
  }

  // --- Курсы преподавателя: участники, прогресс, оценки по журналу
  const teacherCourses = Object.keys(D.MEMBERS).filter((slug) => created[slug])
  for (const slug of teacherCourses) {
    const reg = created[slug]
    const lessons = lessonsOf(reg)
    const gradable = reg.order.filter((i) => i.type !== 'lesson')
    for (const [student, progress, lastActive] of D.MEMBERS[slug]) {
      await enroll(reg, student, 'active', daysAgo(30 + (hashString(`${student}:${slug}`) % 60)))
      const count = slug === 'ux-ui' && student === 's1' ? 4 : Math.round((progress / 100) * lessons.length)
      await markLessons(reg, student, lessons.slice(0, count).map((l) => l.mockId), (i, total) =>
        new Date(Date.now() - (lastActive * DAY + (total - 1 - i) * DAY + 3_600_000)))

      const values = D.GRADE_SEEDS[slug]?.[student] ?? []
      for (const [index, item] of gradable.entries()) {
        const value = values[index]
        if (value === null || value === undefined) continue
        const reference = reg.items[item.mockId]
        if (item.type === 'homework') {
          if (done.has(`${slug}:${student}:${item.mockId}`)) continue
          const max = reference.maxScore
          const sentAt = attemptWhen(`${student}:${item.mockId}`, 0)
          await addSubmission(reg, item.mockId, student, {
            n: 1, note: '', status: 'graded', grade: Math.round((value / 10) * max), feedback: '', sentAt, withFile: false,
          })
        } else {
          const spec = reg.specs[item.mockId]
          const points = Math.round((value / 10) * spec.questions.length)
          for (const attempt of buildTestAttempts(spec, student, points)) await addAttempt(reg, item.mockId, student, attempt)
        }
      }
    }
  }

  // --- Заявки на курсы (дата = момент подачи заявки, не «1 декабря» от daysAgo(2))
  for (const [student, slug, hours] of D.REQUESTS) {
    if (created[slug]) await enroll(created[slug], student, 'pending', hoursAgo(hours))
  }

  // --- Студентка Анна Гуща: js (активный), mssql (завершён), заявка на nodejs
  if (created.js) {
    const reg = created.js
    await enroll(reg, 's1', 'active', daysAgo(40))
    await markLessons(reg, 's1', ['lesson-1', 'lesson-2', 'lesson-3', 'lesson-4', 'lesson-5'], (i) => daysAgo(14 - i * 2))
    {
      const t1 = reg.specs['test-1']
      await addAttempt(reg, 'test-1', 's1', {
        n: 1,
        startedAt: at('2026-11-12T20:16'),
        durationSec: 810,
        correct: t1.questions.length,
        total: t1.questions.length,
        passed: true,
        answers: t1.questions.map((q) => ({
          questionId: q.id,
          selected: q.options.filter((o) => o.correct).map((o) => o.id),
        })),
      })
      const t2 = reg.specs['test-2']
      const correctN = 3
      await addAttempt(reg, 'test-2', 's1', {
        n: 1,
        startedAt: at('2026-11-27T20:54'),
        durationSec: 1085,
        correct: correctN,
        total: t2.questions.length,
        passed: correctN >= t2.passScore,
        answers: t2.questions.map((q, i) => ({
          questionId: q.id,
          selected:
            i < correctN
              ? q.options.filter((o) => o.correct).map((o) => o.id)
              : q.options.filter((o) => !o.correct).slice(0, 1).map((o) => o.id),
        })),
      })
    }
    // ДЗ s7 уже в SUBMISSIONS; здесь только уроки/тесты и статус completed
    await completeCourse(reg, 's7', { base: at('2026-11-02T12:00'), correct: 9, withHomework: false })
    await enroll(reg, 's14', 'active', daysAgo(20))
    await markLessons(reg, 's14', ['lesson-1', 'lesson-2'], (i) => daysAgo(9 - i))
  }
  if (created.mssql) {
    await completeCourse(created.mssql, 's1', { base: at('2026-11-10T19:02'), correct: 9, withHomework: false })
  }
  if (created.nodejs) await enroll(created.nodejs, 's1', 'pending', hoursAgo(8))
  if (created.react) {
    await enroll(created.react, 's3', 'active', daysAgo(25))
    await markLessons(created.react, 's3', ['lesson-1', 'lesson-2', 'lesson-3'], (i) => daysAgo(6 - i))
  }

  // --- Сертификаты (реестр из student.js)
  for (const [number, slug, student, date, score] of D.CERTIFICATES) {
    const reg = created[slug]
    if (!reg) continue
    const enrollment = await prisma.enrollment.findUnique({ where: { courseId_studentId: { courseId: reg.course.id, studentId: users[student].id } } })
    if (!enrollment) continue
    // у Власовой курс UX учебный (92 %), но сертификат из реестра моков сохраняем
    await prisma.certificate.create({ data: { enrollmentId: enrollment.id, number, issuedAt: at(`${date}T12:00:00+03:00`), score } })
  }

  async function completeCourse(reg, student, { base, correct, withHomework }) {
    await prisma.enrollment.create({ data: { courseId: reg.course.id, studentId: users[student].id, status: 'completed', createdAt: new Date(base.getTime() - 40 * DAY) } })
    const lessons = lessonsOf(reg)
    await markLessons(reg, student, lessons.map((l) => l.mockId), (i) => new Date(base.getTime() - (lessons.length - i) * 3_600_000))
    for (const item of reg.order.filter((i) => i.type === 'test')) {
      const spec = reg.specs[item.mockId]
      const n = spec.questions.length
      await addAttempt(reg, item.mockId, student, {
        n: 1,
        startedAt: base,
        durationSec: 940,
        correct: n ? n : correct,
        total: n ? n : 10,
        passed: true,
        // тест с вопросами проходим идеально, без вопросов — только итог
        answers: spec.questions.map((q) => ({ questionId: q.id, selected: q.options.filter((o) => o.correct).map((o) => o.id) })),
      })
    }
    if (withHomework) {
      for (const item of reg.order.filter((i) => i.type === 'homework')) {
        await addSubmission(reg, item.mockId, student, {
          n: 1, note: '', status: 'graded', grade: Math.round(reg.items[item.mockId].maxScore * 0.9), feedback: 'Принято.',
          sentAt: new Date(base.getTime() - DAY), file: { name: 'solution.zip' },
        })
      }
    }
  }
}

// ---- запуск из командной строки
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient()
  try {
    if (process.argv.includes('--if-empty') && (await prisma.user.count()) > 0) {
      console.log('[seed] В БД уже есть пользователи — сид пропущен.')
    } else {
      await runSeed(prisma, { reset: process.argv.includes('--reset') || process.env.SEED_RESET === 'true' })
    }
  } catch (err) {
    console.error('[seed] Ошибка:', err)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}
