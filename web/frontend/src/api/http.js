// HTTP-клиент для /api: cookie refresh_token (httpOnly) уходит с credentials:'include',
// access-токен живёт только в памяти (состояние AuthProvider) и подставляется через bindAuth.

export class ApiError extends Error {
  constructor(status, code, message, fields, retryAfter) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
    this.retryAfter = retryAfter
  }
}

const auth = {
  getToken: () => null,
  setToken: () => {},
  onSessionLost: () => {},
}

/** AuthProvider подключает сюда доступ к токену в памяти и реакцию на потерю сессии. */
export function bindAuth(handlers) {
  Object.assign(auth, handlers)
}

async function parseErrorResponse(response) {
  let data = null
  try {
    data = await response.json()
  } catch {
    // тело не JSON (например, 502 или 413 от прокси)
  }
  const error = data?.error
  const fallback =
    response.status === 413
      ? 'Суммарный размер файлов превышает ограничение сервера.'
      : response.status === 429
        ? 'Слишком много запросов. Попробуйте позже.'
        : 'Ошибка сервера. Попробуйте позже.'
  throw new ApiError(
    response.status,
    error?.code ?? 'HTTP_ERROR',
    error?.message ?? fallback,
    error?.fields,
    Number(response.headers.get('Retry-After')) || undefined,
  )
}

async function rawFetch(path, { method = 'GET', body, token, accept = 'application/json', contentType, rawBody = false, headers: extraHeaders } = {}) {
  const headers = { Accept: accept, ...extraHeaders }
  if (body !== undefined && !rawBody) headers['Content-Type'] = 'application/json'
  if (rawBody && contentType) headers['Content-Type'] = contentType
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : rawBody ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Не удалось связаться с сервером. Проверьте соединение и повторите попытку.')
  }

  if (!response.ok) await parseErrorResponse(response)
  return response
}

async function rawRequest(path, options = {}) {
  const response = await rawFetch(path, options)
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function rawBlob(path, options = {}) {
  const response = await rawFetch(path, { ...options, accept: '*/*' })
  return response.blob()
}

let refreshPromise = null
let lastRefreshCode = null

/** Код ошибки последнего неудачного refresh (например, ACCOUNT_BLOCKED). */
export const getRefreshFailureCode = () => lastRefreshCode

/**
 * Обновляет access-токен по refresh-cookie. Параллельные вызовы делят один промис.
 * Возвращает { user, accessToken } или null, если сессии нет (401).
 * Другие ошибки (сеть, 5xx) пробрасываются.
 */
export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = rawRequest('/api/auth/refresh', { method: 'POST' })
      .then((data) => {
        lastRefreshCode = null
        auth.setToken(data.accessToken)
        return data
      })
      .catch((error) => {
        if (error.status === 401 || error.status === 403) {
          lastRefreshCode = error.code
          auth.setToken(null)
          return null
        }
        throw error
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

async function runWithAuth(runner, path, options = {}) {
  const { auth: withAuth = true, ...rest } = options
  if (!withAuth) return runner(path, rest)

  try {
    return await runner(path, { ...rest, token: auth.getToken() })
  } catch (error) {
    if (error.status === 403 && error.code === 'ACCOUNT_BLOCKED') {
      auth.onSessionLost('blocked')
      throw error
    }
    if (error.status !== 401) throw error

    const session = await refreshSession()
    if (!session) {
      auth.onSessionLost(lastRefreshCode === 'ACCOUNT_BLOCKED' ? 'blocked' : 'expired')
      throw error
    }
    try {
      return await runner(path, { ...rest, token: session.accessToken })
    } catch (retryError) {
      if (retryError.status === 401) auth.onSessionLost('expired')
      throw retryError
    }
  }
}

const inflightGets = new Map()

/**
 * Запрос к API. По умолчанию с Bearer-токеном; при 401 один раз обновляет токен и повторяет запрос.
 * Если обновить не удалось — вызывает onSessionLost (выход на /login).
 * `auth: false` — без токена и без повтора (вход, регистрация).
 * Параллельные GET одного URL делят один in-flight промис (дедупликация).
 * HTTP 429 не ретраится автоматически, чтобы не создавать шторм запросов.
 */
export function request(path, options = {}) {
  const method = (options.method ?? 'GET').toUpperCase()
  if (method === 'GET' && options.dedupe !== false) {
    const key = `${options.auth === false ? 'pub' : 'auth'}:${path}`
    const existing = inflightGets.get(key)
    if (existing) return existing
    const pending = runWithAuth(rawRequest, path, options).finally(() => {
      inflightGets.delete(key)
    })
    inflightGets.set(key, pending)
    return pending
  }
  return runWithAuth(rawRequest, path, options)
}

/** Загрузка бинарного файла с Bearer-токеном и авто-обновлением сессии. */
export function requestBlob(path, options = {}) {
  return runWithAuth(rawBlob, path, options)
}

/** PUT/POST бинарного тела (например, видео урока) с Bearer и авто-обновлением сессии. */
export function requestBinary(path, { method = 'PUT', body, contentType, ...options } = {}) {
  return runWithAuth(rawRequest, path, { ...options, method, body, contentType, rawBody: true })
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  putBinary: (path, body, options) => requestBinary(path, { ...options, method: 'PUT', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  blob: (path, options) => requestBlob(path, { ...options, method: 'GET' }),
}
