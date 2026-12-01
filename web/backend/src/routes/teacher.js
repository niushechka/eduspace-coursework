// Пример маршрутов преподавателя: доступ только одобренному преподавателю.
import { Router } from 'express'

export function createTeacherRouter({ authenticate, requireRole, requireApproved }) {
  const router = Router()
  router.use(authenticate, requireRole('teacher'), requireApproved)

  router.get('/ping', (req, res) => {
    res.json({ ok: true, message: 'Кабинет преподавателя доступен', user: req.user })
  })

  return router
}
