// Вложения домашних заданий: материалы преподавателя и файлы сдач студентов (хранятся в БД).
//   GET    /api/homeworks/:id/attachments            список материалов ДЗ
//   POST   /api/homeworks/:id/attachments            загрузка материалов (преподаватель-владелец)
//   DELETE /api/homeworks/:id/attachments/:fileId    удаление материала
//   GET    /api/attachments/:id/download             скачивание (?inline=1 — открыть pdf/изображение/txt)
import express, { Router } from 'express'
import { badRequest, forbidden, notFound } from '../errors.js'
import { toId } from '../validation.js'
import { requireApproved } from '../middleware/auth.js'
import { requireCourseAccess } from '../services/access.js'
import { contentDisposition, getExtension, INLINE_EXTENSIONS, MAX_FILES, parseUploadedFiles, toAttachmentDto } from '../services/files.js'

const META = { id: true, homeworkId: true, submissionId: true, name: true, size: true, mimeType: true, createdAt: true }

export function createAttachmentsRouter({ prisma, config, authenticate, requireRole, uploadLimit }) {
  const router = Router()
  const uploadBody = express.json({ limit: config.attachmentBodyLimit })

  const loadHomework = async (req) => {
    const id = toId(req.params.id)
    const homework = id && (await prisma.homework.findUnique({ where: { id }, include: { course: true } }))
    if (!homework) throw notFound('Задание не найдено')
    return homework
  }

  router.get('/homeworks/:id/attachments', authenticate, async (req, res) => {
    const homework = await loadHomework(req)
    await requireCourseAccess(prisma, req.user, homework.course)
    const items = await prisma.attachment.findMany({
      where: { homeworkId: homework.id, submissionId: null },
      orderBy: { id: 'asc' },
      select: META,
    })
    res.json({ items: items.map(toAttachmentDto), limits: { maxFiles: MAX_FILES } })
  })

  router.post('/homeworks/:id/attachments', authenticate, requireRole('teacher', 'admin'), uploadLimit, uploadBody, async (req, res) => {
    if (req.user.role === 'teacher') requireApproved(req, res, () => {})
    const homework = await loadHomework(req)
    await requireCourseAccess(prisma, req.user, homework.course)
    const existingCount = await prisma.attachment.count({ where: { homeworkId: homework.id, submissionId: null } })
    // допустимые типы для материалов — общий список (поле accept относится к сдачам студентов)
    const files = parseUploadedFiles(req.body?.files, { existingCount })
    const created = await prisma.$transaction(
      files.map((f) => prisma.attachment.create({ data: { homeworkId: homework.id, uploadedById: req.user.id, ...f }, select: META })),
    )
    res.status(201).json({ items: created.map(toAttachmentDto) })
  })

  router.delete('/homeworks/:id/attachments/:fileId', authenticate, requireRole('teacher', 'admin'), async (req, res) => {
    if (req.user.role === 'teacher') requireApproved(req, res, () => {})
    const homework = await loadHomework(req)
    await requireCourseAccess(prisma, req.user, homework.course)
    const fileId = toId(req.params.fileId)
    const { count } = await prisma.attachment.deleteMany({ where: { id: fileId ?? -1, homeworkId: homework.id, submissionId: null } })
    if (count === 0) throw notFound('Файл не найден')
    res.status(204).end()
  })

  router.get('/attachments/:id/download', authenticate, async (req, res) => {
    const id = toId(req.params.id)
    const file = id && (await prisma.attachment.findUnique({ where: { id }, include: { homework: { include: { course: true } }, submission: true } }))
    if (!file) throw notFound('Файл не найден')

    if (req.user.role === 'student' && file.submissionId && file.submission.studentId !== req.user.id) {
      throw notFound('Файл не найден') // чужая сдача
    }
    if (req.user.role === 'student' || req.user.role === 'teacher' || req.user.role === 'admin') {
      await requireCourseAccess(prisma, req.user, file.homework.course)
    } else {
      throw forbidden()
    }

    const ext = getExtension(file.name)
    const inline = req.query.inline !== undefined && INLINE_EXTENSIONS.includes(ext)
    if (req.query.inline !== undefined && !inline) throw badRequest('Этот тип файла нельзя открыть в браузере — скачайте его')
    res.set({
      'Content-Type': file.mimeType,
      'Content-Length': String(file.data.length),
      'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', file.name),
      // файл пользователя не должен исполнять скрипты на нашем домене
      'Content-Security-Policy': inline ? "default-src 'none'; img-src data:; style-src 'unsafe-inline'" : "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    })
    res.end(file.data)
  })

  return router
}
