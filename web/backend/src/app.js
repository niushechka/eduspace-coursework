// Фабрика Express-приложения. Зависимости (prisma, config) передаются снаружи — это упрощает тесты.
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { createAuthenticate, requireApproved, requireRole } from './middleware/auth.js'
import { errorHandler, ipRateLimit, notFoundHandler, originCheck } from './middleware/security.js'
import { createAdminRouter } from './routes/admin.js'
import { createAttachmentsRouter } from './routes/attachments.js'
import { createAuthRouter } from './routes/auth.js'
import { createCatalogRouter } from './routes/catalog.js'
import { createContactRouter } from './routes/contact.js'
import { createEventsRouter } from './routes/events.js'
import { createStudentRouter } from './routes/student.js'
import { createTeacherRouter } from './routes/teacher.js'
import { createAuthService } from './services/authService.js'
import { createLoginLimiter } from './services/loginLimiter.js'
import { createMailer } from './services/mail.js'
import { createTokenService } from './services/tokenService.js'

export function createApp({ prisma, config }) {
  const app = express()
  app.disable('x-powered-by')
  // За Nginx: берём реальный IP клиента из X-Forwarded-For
  if (config.trustProxy) app.set('trust proxy', config.trustProxy)

  app.use(helmet())

  // CORS нужен только для dev без Docker (фронт на другом origin). За Nginx список пуст.
  if (config.frontendOrigins.length > 0) {
    app.use(
      cors({
        origin: config.frontendOrigins,
        credentials: true,
        methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      }),
    )
  }

  // Лог запросов: только метод, путь (без query) и статус — никаких тел, паролей и токенов
  if (!config.isTest) {
    app.use((req, res, next) => {
      const started = Date.now()
      res.on('finish', () => {
        if (req.path === '/api/health' || req.path === '/api/events') return
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`)
      })
      next()
    })
  }

  // Для загрузки фото профиля, файлов ДЗ и видео урока свой лимит тела (парсятся в самих маршрутах после authenticate)
  const jsonParser = express.json({ limit: config.bodyLimit })
  const ownBodyLimit = (path) =>
    path === '/api/auth/me/avatar' ||
    /^\/api\/homeworks\/\d+\/(attachments|submission)$/.test(path) ||
    /^\/api\/teacher\/lessons\/\d+\/video$/.test(path)
  app.use((req, res, next) => (ownBodyLimit(req.path) ? next() : jsonParser(req, res, next)))
  app.use(cookieParser())

  // Служебный эндпоинт для healthcheck (Docker, Nginx, мониторинг)
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      res.json({ status: 'ok', db: 'ok' })
    } catch {
      res.status(503).json({ status: 'error', db: 'unavailable' })
    }
  })

  const tokens = createTokenService({ prisma, config })
  const limiter = createLoginLimiter({ prisma, config })
  const resetLimiter = createLoginLimiter({
    prisma,
    config: {
      loginLimit: {
        maxAttempts: config.passwordReset.maxAttempts,
        lockMinutes: config.passwordReset.lockMinutes,
      },
    },
  })
  const mailer = createMailer({ config })
  const authService = createAuthService({ prisma, tokens, limiter, resetLimiter, mailer, config })
  const authenticate = createAuthenticate({ prisma, tokens })

  app.use('/api', originCheck(config))
  // Общий лимит запросов к API с одного IP; отдельный, более строгий — на загрузку файлов
  app.use('/api', ipRateLimit(config.apiRateLimit))
  const uploadLimit = ipRateLimit(config.uploadRateLimit)
  app.use('/api/auth', ipRateLimit(config.authRateLimit))
  app.use('/api/auth', createAuthRouter({ config, authService, tokens, authenticate }))
  // SSE: долгий поток событий (уведомления, блокировки, обновления кабинета)
  app.use('/api', createEventsRouter({ prisma, tokens, authenticate }))
  app.use('/api', createContactRouter({ mailer, config }))
  app.use('/api/teacher', createTeacherRouter({ prisma, config, authenticate, requireRole, requireApproved, uploadLimit }))
  app.use('/api/admin', createAdminRouter({ prisma, tokens, mailer, authenticate, requireRole }))
  app.use('/api', createStudentRouter({ prisma, config, authenticate, requireRole, uploadLimit }))
  app.use('/api', createAttachmentsRouter({ prisma, config, authenticate, requireRole, uploadLimit }))
  app.use('/api', createCatalogRouter({ prisma, authenticate }))

  app.use(notFoundHandler)
  app.use(errorHandler(config))

  // Для тестов: доступ к outbox писем
  app.locals.mailer = mailer
  // Для фоновой очистки в server.js
  app.locals.maintenance = async () => {
    await Promise.all([
      tokens.purgeExpired(),
      limiter.purgeOld(),
      authService.purgeExpiredResetTokens(),
      authService.purgeExpiredVerificationTokens(),
    ])
  }
  return app
}
