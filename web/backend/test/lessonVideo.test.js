// Видео урока: загрузка на диск, длительность из durationSeconds, доступ студента, замена/удаление.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createFixture, createUserInDb, enrollInDb, loginAs, startTestServer } from './helpers.js'

function tinyMp4(size = 64) {
  const buf = Buffer.alloc(size)
  buf.writeUInt32BE(Math.min(size, 24), 0)
  buf.write('ftyp', 4)
  buf.write('isom', 8)
  return buf
}

function tinyWebm(size = 32) {
  const buf = Buffer.alloc(size)
  buf[0] = 0x1a
  buf[1] = 0x45
  buf[2] = 0xdf
  buf[3] = 0xa3
  return buf
}

let ctx
let f
let client
let student
let teacher
let uploadDir

before(async () => {
  uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'eduspace-video-'))
  ctx = await startTestServer({ uploadDir })
})
after(async () => {
  await ctx.resetDb()
  await ctx.stop()
  await fs.rm(uploadDir, { recursive: true, force: true })
})
beforeEach(async () => {
  await ctx.resetDb()
  f = await createFixture(ctx.prisma)
  await enrollInDb(ctx.prisma, f.course.id, f.student.id)
  client = ctx.client()
  student = await loginAs(client, 'student@test.ru')
  teacher = await loginAs(client, 'teacher@test.ru')
  await fs.rm(path.join(uploadDir, 'lessons'), { recursive: true, force: true })
})

const putVideo = (lessonId, buffer, { token = teacher, name = 'lesson.mp4', durationSeconds, contentType = 'video/mp4' } = {}) => {
  const params = new URLSearchParams({ name })
  if (durationSeconds != null) params.set('durationSeconds', String(durationSeconds))
  return client.request('PUT', `/api/teacher/lessons/${lessonId}/video?${params}`, {
    token,
    raw: true,
    body: buffer,
    headers: { 'content-type': contentType },
  })
}

describe('видео урока', () => {
  it('преподаватель загружает mp4, длительность округляется вверх до минут', async () => {
    const res = await putVideo(f.l1.id, tinyMp4(), { durationSeconds: 125 })
    assert.equal(res.status, 200)
    assert.equal(res.body.item.minutes, 3)
    assert.equal(res.body.item.hasUploadedVideo, true)
    assert.equal(res.body.item.videoUrl, `/api/lessons/${f.l1.id}/video`)

    const stored = await ctx.prisma.lesson.findUnique({ where: { id: f.l1.id } })
    assert.equal(stored.durationMin, 3)
    assert.equal(stored.videoUrl, `lessons/${f.l1.id}.mp4`)
    await fs.access(path.join(uploadDir, stored.videoUrl))
  })

  it('студент курса скачивает/смотрит видео, чужой — нет', async () => {
    assert.equal((await putVideo(f.l1.id, tinyMp4(), { durationSeconds: 60 })).status, 200)

    const ok = await fetch(`${ctx.baseUrl}/api/lessons/${f.l1.id}/video`, {
      headers: { authorization: `Bearer ${student}` },
    })
    assert.equal(ok.status, 200)
    assert.match(ok.headers.get('content-type') ?? '', /video\/mp4/)
    const bytes = Buffer.from(await ok.arrayBuffer())
    assert.ok(bytes.length >= 8)
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')

    const lesson = await client.get(`/api/lessons/${f.l1.id}`, { token: student })
    assert.equal(lesson.body.lesson.videoUrl, `/api/lessons/${f.l1.id}/video`)

    const outsider = ctx.client()
    await createUserInDb(ctx.prisma, { role: 'student', email: 'other@test.ru', teacherApproved: false })
    const otherToken = await loginAs(outsider, 'other@test.ru')
    const denied = await fetch(`${ctx.baseUrl}/api/lessons/${f.l1.id}/video`, {
      headers: { authorization: `Bearer ${otherToken}` },
    })
    assert.equal(denied.status, 403)
  })

  it('отклоняет чужой тип, exe и слишком большой файл', async () => {
    const exe = await putVideo(f.l1.id, Buffer.from('MZ....'), { name: 'virus.exe', contentType: 'application/octet-stream' })
    assert.equal(exe.status, 400)
    assert.equal(exe.body.error.code, 'FILE_TYPE_NOT_ALLOWED')

    const fake = await putVideo(f.l1.id, Buffer.from('not a video at all!!!!'), { name: 'clip.mp4' })
    assert.equal(fake.status, 400)
    assert.equal(fake.body.error.code, 'FILE_CONTENT_MISMATCH')

    const empty = await putVideo(f.l1.id, Buffer.alloc(0), { name: 'empty.mp4' })
    assert.equal(empty.status, 400)

    const webm = await putVideo(f.l1.id, tinyWebm(), {
      name: 'clip.webm',
      contentType: 'video/webm',
      durationSeconds: 30,
    })
    assert.equal(webm.status, 200)
    assert.equal(webm.body.item.minutes, 1)
  })

  it('замена и удаление: файл с диска убирается, длительность при удалении сохраняется', async () => {
    assert.equal((await putVideo(f.l1.id, tinyMp4(), { durationSeconds: 200 })).status, 200)
    const first = path.join(uploadDir, 'lessons', `${f.l1.id}.mp4`)
    await fs.access(first)

    const replaced = await putVideo(f.l1.id, tinyWebm(), {
      name: 'new.webm',
      contentType: 'video/webm',
      durationSeconds: 90,
    })
    assert.equal(replaced.status, 200)
    assert.equal(replaced.body.item.minutes, 2)
    await assert.rejects(() => fs.access(first))
    await fs.access(path.join(uploadDir, 'lessons', `${f.l1.id}.webm`))

    const removed = await client.delete(`/api/teacher/lessons/${f.l1.id}/video`, { token: teacher })
    assert.equal(removed.status, 200)
    assert.equal(removed.body.item.videoUrl, null)
    assert.equal(removed.body.item.minutes, 2)
    await assert.rejects(() => fs.access(path.join(uploadDir, 'lessons', `${f.l1.id}.webm`)))
  })

  it('студент и чужой преподаватель не могут загружать видео', async () => {
    assert.equal((await putVideo(f.l1.id, tinyMp4(), { token: student })).status, 403)
    const other = ctx.client()
    await createUserInDb(ctx.prisma, {
      role: 'teacher',
      email: 'other-teacher@test.ru',
      teacherApproved: true,
    })
    const otherToken = await loginAs(other, 'other-teacher@test.ru')
    assert.equal((await putVideo(f.l1.id, tinyMp4(), { token: otherToken })).status, 404)
  })
})
