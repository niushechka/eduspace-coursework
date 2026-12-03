// Маршруты /api/auth: регистрация, вход, обновление и отзыв сессий, профиль, смена пароля.
import express, { Router } from 'express'
import { realtime } from '../services/realtime.js'

export function createAuthRouter({ config, authService, tokens, authenticate }) {
  const router = Router()
  const cookieName = config.refresh.cookieName

  // Refresh-токен — только в httpOnly cookie, доступной лишь маршрутам /api/auth
  const cookieBase = {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    path: '/api/auth',
  }
  const setRefreshCookie = (res, session) => {
    res.cookie(cookieName, session.refreshToken, {
      ...cookieBase,
      ...(session.refreshMaxAgeMs ? { maxAge: session.refreshMaxAgeMs } : {}),
    })
  }
  const clearRefreshCookie = (res) => res.clearCookie(cookieName, cookieBase)

  const metaOf = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') })

  // Ответы с токенами нельзя кэшировать
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  const sessionResponse = (user, session) => ({
    user,
    accessToken: session.accessToken,
    expiresIn: config.jwt.accessTtlSeconds,
  })

  router.post('/register', async (req, res) => {
    const { user, message } = await authService.register(req.body, metaOf(req))
    // сессию не выдаём — сначала подтверждение email
    res.status(201).json({ user, message })
  })

  router.post('/login', async (req, res) => {
    const { user, session } = await authService.login(req.body ?? {}, metaOf(req))
    setRefreshCookie(res, session)
    res.json(sessionResponse(user, session))
  })

  router.post('/refresh', async (req, res) => {
    try {
      const { user, session } = await authService.refresh(req.cookies?.[cookieName], metaOf(req))
      setRefreshCookie(res, session)
      res.json(sessionResponse(user, session))
    } catch (err) {
      clearRefreshCookie(res)
      throw err
    }
  })

  router.post('/logout', async (req, res) => {
    await tokens.revokeByRawToken(req.cookies?.[cookieName])
    clearRefreshCookie(res)
    res.status(204).end()
  })

  router.post('/logout-all', authenticate, async (req, res) => {
    await tokens.revokeAllForUser(req.user.id)
    clearRefreshCookie(res)
    res.status(204).end()
  })

  router.get('/me', authenticate, async (req, res) => {
    res.json({ user: await authService.getProfile(req.user.id) })
  })

  router.patch('/me', authenticate, async (req, res) => {
    const user = await authService.updateProfile(req.user.id, req.body)
    // Другие вкладки того же пользователя подтянут ФИО без перезагрузки
    realtime.publish(req.user.id, { type: 'user.updated', user })
    res.json({ user })
  })

  // Фото профиля: { image: "data:image/jpeg;base64,..." }. Лимит тела — только на этом маршруте
  // (глобальный express.json его пропускает), парсинг после authenticate.
  router.put('/me/avatar', authenticate, express.json({ limit: config.avatarBodyLimit }), async (req, res) => {
    const user = await authService.setAvatar(req.user.id, req.body?.image)
    res.json({ user })
  })

  router.delete('/me/avatar', authenticate, async (req, res) => {
    res.json({ user: await authService.removeAvatar(req.user.id) })
  })

  router.post('/change-password', authenticate, async (req, res) => {
    await authService.changePassword(req.user.id, req.sid, req.body)
    res.json({ message: 'Пароль изменён. На остальных устройствах выполнен выход' })
  })

  router.post('/forgot-password', async (req, res) => {
    const result = await authService.requestPasswordReset(req.body ?? {}, metaOf(req))
    res.json(result)
  })

  router.post('/reset-password', async (req, res) => {
    const result = await authService.resetPassword(req.body ?? {}, metaOf(req))
    res.json(result)
  })

  router.post('/verify-email', async (req, res) => {
    const result = await authService.verifyEmail(req.body ?? {}, metaOf(req))
    res.json(result)
  })

  // Удобно для ссылок из писем: GET /api/auth/verify-email?token=…
  router.get('/verify-email', async (req, res) => {
    const result = await authService.verifyEmail({ token: req.query?.token }, metaOf(req))
    res.json(result)
  })

  router.post('/resend-verification', async (req, res) => {
    const result = await authService.resendEmailVerification(req.body ?? {}, metaOf(req))
    res.json(result)
  })

  return router
}
