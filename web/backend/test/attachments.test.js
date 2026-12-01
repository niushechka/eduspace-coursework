// Вложения ДЗ (хранятся в БД): лимиты, типы, проверка содержимого, доступ.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, it } from 'node:test'
import { b64, createFixture, createUserInDb, enrollInDb, loginAs, PDF, PNG, startTestServer } from './helpers.js'

const ALL_FORMATS = ['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']

let ctx
let f
let client
let student
let teacher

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
  client = ctx.client()
  student = await loginAs(client, 'student@test.ru')
  teacher = await loginAs(client, 'teacher@test.ru')
})

const upload = (files, token = teacher, hw = f.hw1) => client.post(`/api/homeworks/${hw.id}/attachments`, { files }, { token })
const file = (name, data = PDF) => ({ name, data })

describe('материалы к ДЗ', () => {
  it('преподаватель загружает файл, студент курса его видит и скачивает', async () => {
    const res = await upload([file('Условие.pdf')])
    assert.equal(res.status, 201)
    assert.equal(res.body.items[0].name, 'Условие.pdf')
    assert.equal(res.body.items[0].type, 'application/pdf')
    assert.ok(res.body.items[0].size > 0)
    assert.ok(!JSON.stringify(res.body).includes('data'), 'содержимое не отдаётся в списке')

    const list = await client.get(`/api/homeworks/${f.hw1.id}/attachments`, { token: student })
    assert.equal(list.body.items.length, 1)
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.equal(detail.body.materials.length, 1)

    const id = res.body.items[0].id
    const download = await fetch(`${ctx.baseUrl}/api/attachments/${id}/download`, { headers: { authorization: `Bearer ${student}` } })
    assert.equal(download.status, 200)
    assert.equal(download.headers.get('content-type'), 'application/pdf')
    assert.match(download.headers.get('content-disposition'), /^attachment; filename=.*filename\*=UTF-8''%D0%A3/)
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff')
    assert.match(download.headers.get('content-security-policy'), /sandbox/)
    assert.equal(Buffer.from(await download.arrayBuffer()).toString('base64'), PDF)

    const inline = await fetch(`${ctx.baseUrl}/api/attachments/${id}/download?inline=1`, { headers: { authorization: `Bearer ${student}` } })
    assert.match(inline.headers.get('content-disposition'), /^inline/)
    await inline.arrayBuffer()
  })

  it('типы: запрещённое расширение, несоответствие содержимого и пустой файл отклоняются', async () => {
    const exe = await upload([file('virus.exe', b64('MZ....'))])
    assert.equal(exe.status, 400)
    assert.equal(exe.body.error.code, 'FILE_TYPE_NOT_ALLOWED')

    const fake = await upload([file('photo.png', b64('это не картинка'))])
    assert.equal(fake.status, 400)
    assert.equal(fake.body.error.code, 'FILE_CONTENT_MISMATCH')
    assert.equal((await upload([file('empty.txt', '')])).status, 400)
    assert.equal((await upload([file('bad.txt', '!!! не base64 !!!')])).body.error.code, 'INVALID_FILE')
    assert.equal((await upload([])).status, 400)

    // разрешённые расширения из ТЗ принимаются (проверка по сигнатуре)
    const ok = await upload([file('a.png', PNG), file('b.txt', b64('привет')), file('c.json', b64('{"a":1}')), file('d.svg', b64('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))])
    assert.equal(ok.status, 201)
    assert.equal(ok.body.items.length, 4)
    // атомарность: при ошибке в пакете не сохраняется ничего
    assert.equal((await upload([file('ok.txt', b64('x')), file('bad.exe', b64('x'))])).status, 400)
    assert.equal(await ctx.prisma.attachment.count(), 4)
  })

  it('размер: файл больше 10 МБ — 413, ровно 10 МБ — можно', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 + 1)]).toString('base64')
    const res = await upload([file('big.pdf', big)])
    assert.equal(res.status, 413)
    assert.equal(res.body.error.code, 'FILE_TOO_LARGE')

    const exact = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 - 9)]).toString('base64')
    assert.equal((await upload([file('exact.pdf', exact)])).status, 201)
  })

  it('не более 10 файлов на задание', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => file(`f${i}.txt`, b64(`файл ${i}`)))
    assert.equal((await upload(ten)).status, 201)
    const extra = await upload([file('eleventh.txt', b64('x'))])
    assert.equal(extra.status, 400)
    assert.equal(extra.body.error.code, 'TOO_MANY_FILES')
    assert.equal(await ctx.prisma.attachment.count(), 10)
    // у другого ДЗ свой счётчик
    assert.equal((await upload([file('x.txt', b64('x'))], teacher, f.hw2)).status, 201)
  })

  it('удаление: только владелец курса; после удаления файл недоступен', async () => {
    const created = await upload([file('a.txt', b64('x'))])
    const id = created.body.items[0].id
    assert.equal((await client.delete(`/api/homeworks/${f.hw1.id}/attachments/${id}`, { token: student })).status, 403)

    await createUserInDb(ctx.prisma, { role: 'teacher', email: 'teacher2@test.ru', teacherApproved: true })
    const other = await loginAs(client, 'teacher2@test.ru')
    assert.equal((await client.delete(`/api/homeworks/${f.hw1.id}/attachments/${id}`, { token: other })).status, 404)
    assert.equal((await upload([file('b.txt', b64('x'))], other)).status, 404)

    assert.equal((await client.delete(`/api/homeworks/${f.hw1.id}/attachments/${id}`, { token: teacher })).status, 204)
    assert.equal((await client.get(`/api/attachments/${id}/download`, { token: student })).status, 404)
  })
})

describe('доступ к вложениям', () => {
  it('студент без записи не видит и не скачивает; студент не может загружать материалы', async () => {
    const created = await upload([file('a.txt', b64('x'))])
    const id = created.body.items[0].id
    await createUserInDb(ctx.prisma, { role: 'student', email: 'outsider@test.ru' })
    const outsider = await loginAs(client, 'outsider@test.ru')
    assert.equal((await client.get(`/api/homeworks/${f.hw1.id}/attachments`, { token: outsider })).status, 403)
    assert.equal((await client.get(`/api/attachments/${id}/download`, { token: outsider })).status, 403)
    assert.equal((await upload([file('b.txt', b64('x'))], student)).status, 403)
    assert.equal((await client.get(`/api/attachments/${id}/download`)).status, 401)
  })

  it('чужой преподаватель не скачивает файлы курса, чужой студент — файлы чужой сдачи', async () => {
    const sent = await client.post(`/api/homeworks/${f.hw1.id}/submission`, { content: 'Готово', files: [file('work.txt', b64('моя работа'))] }, { token: student })
    assert.equal(sent.status, 201)
    const fileId = sent.body.submission.files[0].id

    // однокурсник
    const peer = await createUserInDb(ctx.prisma, { role: 'student', email: 'peer@test.ru' })
    await enrollInDb(ctx.prisma, f.course.id, peer.id)
    const peerToken = await loginAs(client, 'peer@test.ru')
    assert.equal((await client.get(`/api/attachments/${fileId}/download`, { token: peerToken })).status, 404)
    // материалы к ДЗ однокурсник видит, а список материалов не содержит файлов сдач
    assert.equal((await client.get(`/api/homeworks/${f.hw1.id}/attachments`, { token: peerToken })).body.items.length, 0)

    await createUserInDb(ctx.prisma, { role: 'teacher', email: 'teacher2@test.ru', teacherApproved: true })
    const other = await loginAs(client, 'teacher2@test.ru')
    assert.equal((await client.get(`/api/attachments/${fileId}/download`, { token: other })).status, 404)

    // владелец студент и преподаватель курса — могут
    assert.equal((await fetch(`${ctx.baseUrl}/api/attachments/${fileId}/download`, { headers: { authorization: `Bearer ${student}` } })).status, 200)
    assert.equal((await fetch(`${ctx.baseUrl}/api/attachments/${fileId}/download`, { headers: { authorization: `Bearer ${teacher}` } })).status, 200)
  })
})

describe('файлы сдачи ДЗ', () => {
  const submit = (body, token = student, hw = f.hw1) => client.post(`/api/homeworks/${hw.id}/submission`, body, { token })

  it('сдача с файлами и комментарием; новая сдача заменяет непроверенную; нужен файл или комментарий', async () => {
    const first = await submit({ content: 'Первая версия', files: [file('v1.txt', b64('v1'))] })
    assert.equal(first.status, 201)
    assert.equal(first.body.submission.status, 'review')
    assert.equal(first.body.submission.statusLabel, 'На проверке')
    assert.equal(first.body.submission.n, 1)

    const second = await submit({ files: [file('v2.txt', b64('v2'))] })
    assert.equal(second.body.submission.n, 2)
    const view = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(view.body.submissions.map((s) => s.status), ['replaced', 'review'])
    assert.equal(view.body.status, 'review')

    assert.equal((await submit({})).status, 400)
    const notes = await client.get('/api/teacher/notifications', { token: teacher })
    assert.match(notes.body.items[0].title, /Новая работа: Тестов Тест — «ДЗ 1», попытка 2/)
  })

  it('допустимые форматы задаёт ДЗ (accept), общий лимит и тип проверяются', async () => {
    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { accept: ['py', 'zip'] } })
    const wrongType = await submit({ files: [file('notes.txt', b64('x'))] })
    assert.equal(wrongType.status, 400)
    assert.equal(wrongType.body.error.code, 'FILE_TYPE_NOT_ALLOWED')
    assert.equal((await submit({ files: [file('calc.py', b64('print(1)'))] })).status, 201)
    assert.equal((await submit({ files: [file('calc.zip', b64('not zip'))] })).body.error.code, 'FILE_CONTENT_MISMATCH')

    const eleven = Array.from({ length: 11 }, (_, i) => file(`f${i}.py`, b64('x')))
    assert.equal((await submit({ files: eleven })).body.error.code, 'TOO_MANY_FILES')
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(detail.body.homework.accept, ['.py', '.zip'])
  })

  it('формат ответа по умолчанию: разрешены текст и все файловые категории', async () => {
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(detail.body.homework.answerFormats, ALL_FORMATS)
    for (const ext of ['.docx', '.jpeg', '.xlsx', '.pptx', '.7z', '.py']) assert.ok(detail.body.homework.accept.includes(ext), ext)
    assert.equal((await submit({ content: 'Только текст' })).status, 201)
    assert.equal((await submit({ files: [file('only.txt', b64('x'))] })).status, 201)
    assert.equal((await submit({ files: [file('calc.py', b64('print(1)'))] })).status, 201, 'исходники принимаются без accept')
    assert.equal((await submit({ files: [file('data.csv', b64('a;b'))] })).status, 201)
  })

  it('ДЗ с категориями файлов: расширение должно входить в разрешённые, MIME клиента не учитывается', async () => {
    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { answerFormats: ['document', 'image'] } })
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(detail.body.homework.answerFormats, ['document', 'image'])
    assert.deepEqual(detail.body.homework.accept, ['.docx', '.doc', '.txt', '.pdf', '.odt', '.rtf', '.md', '.jpeg', '.jpg', '.png', '.gif', '.webp'])

    const zip = await submit({ files: [file('work.zip', b64('PK\u0003\u0004zip'))] })
    assert.equal(zip.status, 400)
    assert.equal(zip.body.error.code, 'ANSWER_FILE_TYPE_NOT_ALLOWED')
    assert.match(zip.body.error.message, /\.docx.*\.png/)
    assert.match(zip.body.error.fields.files, /work\.zip/)
    // подмена MIME-типа и «двойное» расширение не помогают
    const spoof = await submit({ files: [{ name: 'x.exe.zip', type: 'application/pdf', data: PDF }] })
    assert.equal(spoof.body.error.code, 'ANSWER_FILE_TYPE_NOT_ALLOWED')
    const noExt = await submit({ files: [file('README', b64('x'))] })
    assert.equal(noExt.body.error.code, 'ANSWER_FILE_TYPE_NOT_ALLOWED')
    // один неподходящий файл отклоняет всю сдачу
    const mixed = await submit({ files: [file('ok.pdf'), file('bad.xlsx', b64('x'))] })
    assert.equal(mixed.body.error.code, 'ANSWER_FILE_TYPE_NOT_ALLOWED')
    assert.equal(await ctx.prisma.submission.count(), 0, 'отклонённые сдачи не сохраняются')

    // разрешённые: общее для категорий (pdf), регистр расширения не важен, содержимое всё равно проверяется
    assert.equal((await submit({ files: [file('Отчёт.PDF')] })).status, 201)
    assert.equal((await submit({ files: [{ name: 'photo.png', data: PNG }] })).status, 201)
    assert.equal((await submit({ files: [file('fake.png', PDF)] })).body.error.code, 'FILE_CONTENT_MISMATCH')
  })

  it('собственный список accept ДЗ сужает категории, но не расширяет их', async () => {
    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { answerFormats: ['document'], accept: ['pdf', 'zip'] } })
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(detail.body.homework.accept, ['.pdf'])
    assert.equal((await submit({ files: [file('a.pdf')] })).status, 201)
    assert.equal((await submit({ files: [file('a.txt', b64('x'))] })).body.error.code, 'FILE_TYPE_NOT_ALLOWED')
    assert.equal((await submit({ files: [file('a.zip', b64('PK\u0003\u0004'))] })).body.error.code, 'ANSWER_FILE_TYPE_NOT_ALLOWED')
  })

  it('ДЗ только с текстовым ответом: файлы отклоняются, пустой текст — тоже', async () => {
    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { answerFormats: ['text_field'] } })
    const detail = await client.get(`/api/homeworks/${f.hw1.id}`, { token: student })
    assert.deepEqual(detail.body.homework.answerFormats, ['text_field'])
    assert.deepEqual(detail.body.homework.accept, [])

    const withFile = await submit({ content: 'Ответ', files: [file('work.txt', b64('x'))] })
    assert.equal(withFile.status, 400)
    assert.equal(withFile.body.error.code, 'ANSWER_FORMAT_NOT_ALLOWED')
    assert.ok(withFile.body.error.fields.files)
    const onlyFile = await submit({ files: [file('work.txt', b64('x'))] })
    assert.equal(onlyFile.body.error.code, 'ANSWER_FORMAT_NOT_ALLOWED')
    assert.equal((await submit({})).status, 400)
    assert.equal((await ctx.prisma.submission.count()), 0, 'отклонённые сдачи не сохраняются')

    assert.equal((await submit({ content: 'Мой ответ' })).status, 201)
  })

  it('ДЗ только с файловыми категориями: текстовый ответ отклоняется, подходящий файл принимается', async () => {
    await ctx.prisma.homework.update({ where: { id: f.hw1.id }, data: { answerFormats: ['document'] } })

    const text = await submit({ content: 'Просто текст' })
    assert.equal(text.status, 400)
    assert.equal(text.body.error.code, 'ANSWER_FORMAT_NOT_ALLOWED')
    assert.ok(text.body.error.fields.content)
    const both = await submit({ content: 'Комментарий', files: [file('work.txt', b64('x'))] })
    assert.equal(both.body.error.code, 'ANSWER_FORMAT_NOT_ALLOWED')
    assert.equal((await ctx.prisma.submission.count()), 0)

    const ok = await submit({ files: [file('work.txt', b64('x'))] })
    assert.equal(ok.status, 201)
    assert.equal(ok.body.submission.files.length, 1)
  })

  it('миграция: text -> text_field, file -> все файловые категории, без повторов и неизвестных ключей', async () => {
    const sql = readFileSync(new URL('../prisma/migrations/20261201200000_answer_format_categories/migration.sql', import.meta.url), 'utf8')
      .split('\n').filter((line) => !line.trim().startsWith('--')).join('\n')
    const statements = sql.split(';').map((s) => s.trim()).filter(Boolean)
    assert.ok(statements.length >= 2)
    const cases = [
      [['text', 'file'], ALL_FORMATS],
      [['text'], ['text_field']],
      [['file'], ALL_FORMATS.slice(1)],
      [['file', 'text', 'file', 'bogus'], ALL_FORMATS],
      [['bogus'], ALL_FORMATS],
      [['image', 'text'], ['text_field', 'image']],
    ]
    const ids = []
    for (const [legacy] of cases) {
      const row = await ctx.prisma.homework.create({ data: { courseId: f.course.id, title: `legacy ${legacy.join()}` } })
      await ctx.prisma.$executeRawUnsafe(`UPDATE "homeworks" SET "answer_formats" = $1::text[] WHERE id = $2`, legacy, row.id)
      ids.push(row.id)
    }
    for (const statement of statements) await ctx.prisma.$executeRawUnsafe(statement)
    for (const [i, [, expected]] of cases.entries()) {
      const row = await ctx.prisma.homework.findUnique({ where: { id: ids[i] } })
      assert.deepEqual(row.answerFormats, expected, JSON.stringify(cases[i][0]))
    }
    const fresh = await ctx.prisma.homework.create({ data: { courseId: f.course.id, title: 'новое' } })
    assert.deepEqual(fresh.answerFormats, ALL_FORMATS, 'значение по умолчанию обновлено')
  })

  it('принятую работу повторно сдать нельзя; закрытый модуль и чужой курс недоступны', async () => {
    assert.equal((await submit({ content: 'Модуль закрыт' }, student, f.hw2)).body.error.code, 'MODULE_LOCKED')
    await submit({ content: 'Работа' })
    const [submission] = await ctx.prisma.submission.findMany()
    await ctx.prisma.submission.update({ where: { id: submission.id }, data: { status: 'graded', grade: 8 } })
    const again = await submit({ content: 'Ещё раз' })
    assert.equal(again.status, 409)
    assert.equal(again.body.error.code, 'ALREADY_ACCEPTED')
    assert.equal((await submit({ content: 'x' }, teacher)).status, 403)
  })
})
