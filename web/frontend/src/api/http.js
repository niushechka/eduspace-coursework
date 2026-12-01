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

async function rawRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Не удалось связаться с сервером. Проверьте соединение и повторите попытку.')
  }

  if (response.status === 204) return null

  let data = null
  try {
    data = await response.json()
  } catch {
    // тело не JSON (например, 502 от прокси)
  }
  if (!response.ok) {
    const error = data?.error
    throw new ApiError(
      response.status,
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? 'Ошибка сервера. Попробуйте позже.',
      error?.fields,
      Number(response.headers.get('Retry-After')) || undefined,
    )
  }
  return data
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

/**
 * Запрос к API. По умолчанию с Bearer-токеном; при 401 один раз обновляет токен и повторяет запрос.
 * Если обновить не удалось — вызывает onSessionLost (выход на /login).
 * `auth: false` — без токена и без повтора (вход, регистрация).
 */
export async function request(path, options = {}) {
  const { auth: withAuth = true, ...rest } = options
  if (!withAuth) return rawRequest(path, rest)

  try {
    return await rawRequest(path, { ...rest, token: auth.getToken() })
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
      return await rawRequest(path, { ...rest, token: session.accessToken })
    } catch (retryError) {
      if (retryError.status === 401) auth.onSessionLost('expired')
      throw retryError
    }
  }
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
}
