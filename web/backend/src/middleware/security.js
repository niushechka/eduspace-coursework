// Защитные middleware: проверка Origin, простой лимит запросов по IP, обработка ошибок.
import { HttpError, notFound, tooMany } from '../errors.js'

/**
 * Дополнительная защита от CSRF для cookie-эндпоинтов: если браузер прислал Origin,
 * он должен совпадать с хостом API (same-origin через Nginx) или быть в FRONTEND_ORIGIN.
 * Запросы без Origin (curl, серверные вызовы) пропускаются.
 */
export function originCheck(config) {
  const allowed = new Set(config.frontendOrigins)
  return (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
    const origin = req.get('origin')
    if (!origin || origin === 'null') return next()
    let host
    try {
      host = new URL(origin).host
    } catch {
      throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Запрос с недопустимого источника')
    }
    if (allowed.has(origin.replace(/\/$/, '')) || host === req.get('host')) return next()
    throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Запрос с недопустимого источника')
  }
}

/** Фиксированное окно: не более max запросов за windowMs с одного IP (в памяти процесса). */
export function ipRateLimit({ windowMs, max }) {
  const hits = new Map()
  const timer = setInterval(() => {
    const now = Date.now()
    for (const [ip, entry] of hits) if (entry.resetAt <= now) hits.delete(ip)
  }, windowMs)
  timer.unref()

  return (req, res, next) => {
    const now = Date.now()
    let entry = hits.get(req.ip)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs }
      hits.set(req.ip, entry)
    }
    entry.count += 1
    if (entry.count > max) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000)
      throw tooMany('Слишком много запросов. Попробуйте позже', retryAfterSec)
    }
    next()
  }
}

export const notFoundHandler = (_req, _res, next) => next(notFound('Маршрут не найден', 'ROUTE_NOT_FOUND'))

/** Центральный обработчик ошибок: всегда { error: { code, message, fields? } }. */
export function errorHandler(config) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    let status = 500
    let code = 'INTERNAL_ERROR'
    let message = 'Внутренняя ошибка сервера'
    let fields

    if (err instanceof HttpError) {
      ;({ status, code, message, fields } = err)
      if (err.retryAfterSec) res.set('Retry-After', String(err.retryAfterSec))
    } else if (err?.type === 'entity.parse.failed') {
      status = 400
      code = 'INVALID_JSON'
      message = 'Некорректный JSON в теле запроса'
    } else if (err?.type === 'entity.too.large') {
      status = 413
      code = 'PAYLOAD_TOO_LARGE'
      message = 'Слишком большое тело запроса'
    } else if (!config.isTest) {
      // Логируем только тип и сообщение: тело запроса, пароли и токены не выводим
      console.error(`[error] ${req.method} ${req.path}:`, err?.name, err?.message)
    }

    res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}) } })
  }
}
