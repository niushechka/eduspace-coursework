// Единый формат ошибок API: { error: { code, message, fields? } }

export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export const badRequest = (message, fields, code = 'VALIDATION_ERROR') => new HttpError(400, code, message, fields)
export const unauthorized = (message = 'Требуется авторизация', code = 'UNAUTHORIZED') => new HttpError(401, code, message)
export const forbidden = (message = 'Недостаточно прав для выполнения действия', code = 'FORBIDDEN') =>
  new HttpError(403, code, message)
export const notFound = (message = 'Ресурс не найден', code = 'NOT_FOUND') => new HttpError(404, code, message)
export const conflict = (message, fields, code = 'CONFLICT') => new HttpError(409, code, message, fields)
export const tooMany = (message, retryAfterSec) => {
  const err = new HttpError(429, 'TOO_MANY_REQUESTS', message)
  err.retryAfterSec = retryAfterSec
  return err
}
