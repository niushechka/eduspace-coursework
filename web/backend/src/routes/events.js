// SSE: GET /api/events — поток событий для авторизованного пользователя.
import { Router } from 'express'
import { realtime } from '../services/realtime.js'

/**
 * @param {{ prisma: import('@prisma/client').PrismaClient, tokens: { isSessionActive: Function }, authenticate: Function }} deps
 */
export function createEventsRouter({ prisma, tokens, authenticate }) {
  const router = Router()

  router.get('/events', authenticate, async (req, res) => {
    const userId = req.user.id
    const sid = req.sid

    res.status(200)
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    // Отключаем таймаут сокета Node на длительное соединение
    req.socket?.setTimeout?.(0)
    res.flushHeaders?.()

    const unsubscribe = realtime.subscribe(userId, res)

    // Периодически проверяем, что сессия ещё жива и аккаунт не заблокирован
    const guard = setInterval(async () => {
      try {
        if (res.writableEnded) {
          clearInterval(guard)
          return
        }
        const active = await tokens.isSessionActive(sid, userId)
        if (!active) {
          realtime.publish(userId, {
            type: 'session.revoked',
            message: 'Сессия завершена. Войдите заново.',
          })
          clearInterval(guard)
          unsubscribe()
          res.end()
          return
        }
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { isBlocked: true },
        })
        if (!user || user.isBlocked) {
          realtime.publish(userId, {
            type: 'account.blocked',
            message: 'Ваша учётная запись заблокирована администратором. Обратитесь к администратору.',
          })
          clearInterval(guard)
          unsubscribe()
          realtime.closeUser(userId)
        }
      } catch {
        // временный сбой БД — не рвём поток
      }
    }, 30_000)
    guard.unref?.()

    req.on('close', () => {
      clearInterval(guard)
      unsubscribe()
    })
  })

  return router
}
