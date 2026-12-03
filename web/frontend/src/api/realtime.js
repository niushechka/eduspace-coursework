/**
 * SSE-клиент через fetch (нужен Authorization: Bearer — нативный EventSource заголовки не шлёт).
 * Переподключение с экспоненциальным backoff.
 */

const MAX_BACKOFF_MS = 30_000

function parseSseChunk(buffer, onEvent) {
  const parts = buffer.split('\n\n')
  const rest = parts.pop() ?? ''
  for (const block of parts) {
    const lines = block.split('\n')
    const dataLines = []
    for (const line of lines) {
      if (line.startsWith(':')) continue
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    if (dataLines.length === 0) continue
    const raw = dataLines.join('\n')
    try {
      onEvent(JSON.parse(raw))
    } catch {
      // не JSON — игнорируем
    }
  }
  return rest
}

/**
 * @param {{
 *   getToken: () => string | null,
 *   onEvent: (event: object) => void,
 *   onStatus?: (status: 'connecting' | 'open' | 'closed') => void,
 * }} options
 * @returns {{ stop: () => void }}
 */
export function connectRealtime({ getToken, onEvent, onStatus }) {
  let stopped = false
  let controller = null
  let attempt = 0
  let timer = null

  const clearTimer = () => {
    if (timer != null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const schedule = (ms) => {
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      void loop()
    }, ms)
  }

  const loop = async () => {
    if (stopped) return
    const token = getToken()
    if (!token) {
      onStatus?.('closed')
      schedule(1500)
      return
    }

    onStatus?.('connecting')
    controller = new AbortController()
    try {
      const response = await fetch('/api/events', {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        signal: controller.signal,
      })

      if (response.status === 401 || response.status === 403) {
        onStatus?.('closed')
        // токен протух / аккаунт — ждём обновления сессии снаружи
        schedule(4000)
        return
      }
      if (!response.ok || !response.body) {
        throw new Error(`SSE HTTP ${response.status}`)
      }

      attempt = 0
      onStatus?.('open')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (!stopped) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        buffer = parseSseChunk(buffer, onEvent)
      }
    } catch (error) {
      if (stopped || error?.name === 'AbortError') return
    } finally {
      controller = null
      onStatus?.('closed')
    }

    if (stopped) return
    attempt += 1
    const delay = Math.min(MAX_BACKOFF_MS, 800 * 2 ** Math.min(attempt, 5))
    schedule(delay)
  }

  void loop()

  return {
    stop() {
      stopped = true
      clearTimer()
      controller?.abort()
      onStatus?.('closed')
    },
  }
}
