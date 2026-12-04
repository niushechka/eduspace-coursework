/**
 * In-process SSE hub: authenticated clients subscribe; mutations publish events by userId.
 * One Node process = one hub (достаточно для курсовой / одного контейнера api).
 */

const HEARTBEAT_MS = 20_000

function createHub() {
  /** @type {Map<number, Set<import('express').Response>>} */
  const clients = new Map()

  function add(userId, res) {
    let set = clients.get(userId)
    if (!set) {
      set = new Set()
      clients.set(userId, set)
    }
    set.add(res)
  }

  function remove(userId, res) {
    const set = clients.get(userId)
    if (!set) return
    set.delete(res)
    if (set.size === 0) clients.delete(userId)
  }

  function write(res, payload) {
    try {
      if (res.writableEnded) return false
      res.write(`data: ${JSON.stringify(payload)}\n\n`)
      return true
    } catch {
      return false
    }
  }

  /** Отправить событие одному пользователю (все его открытые вкладки/окна). */
  function publish(userId, event) {
    const set = clients.get(userId)
    if (!set || set.size === 0) return 0
    let ok = 0
    for (const res of [...set]) {
      if (write(res, event)) ok += 1
      else {
        set.delete(res)
        try {
          res.end()
        } catch {
          // соединение уже закрыто
        }
      }
    }
    if (set.size === 0) clients.delete(userId)
    return ok
  }

  function publishMany(userIds, event) {
    const unique = new Set((userIds ?? []).filter((id) => Number.isInteger(id)))
    let total = 0
    for (const id of unique) total += publish(id, event)
    return total
  }

  /** Закрыть все SSE-соединения пользователя (после блокировки / отзыва сессий). */
  function closeUser(userId) {
    const set = clients.get(userId)
    if (!set) return
    for (const res of [...set]) {
      try {
        res.end()
      } catch {
        // ignore
      }
    }
    clients.delete(userId)
  }

  function subscribe(userId, res) {
    add(userId, res)
    write(res, { type: 'connected', at: new Date().toISOString() })

    const onClose = () => {
      clearInterval(heartbeat)
      remove(userId, res)
    }
    res.on('close', onClose)

    const heartbeat = setInterval(() => {
      try {
        if (res.writableEnded) {
          onClose()
          return
        }
        res.write(`: ping ${Date.now()}\n\n`)
      } catch {
        onClose()
      }
    }, HEARTBEAT_MS)
    heartbeat.unref?.()

    return () => {
      clearInterval(heartbeat)
      remove(userId, res)
    }
  }

  async function publishToAdmins(prisma, event) {
    const admins = await prisma.user.findMany({
      where: { role: { code: 'admin' }, isBlocked: false },
      select: { id: true },
    })
    return publishMany(
      admins.map((a) => a.id),
      event,
    )
  }

  /** Всем открытым SSE-клиентам (каталог студента в другом окне и т.п.). */
  function broadcast(event) {
    let total = 0
    for (const userId of [...clients.keys()]) total += publish(userId, event)
    return total
  }

  /** Публичный каталог: категории/курсы изменились — клиенты сбрасывают кэш. */
  function publishCatalogChanged(extra = {}) {
    return broadcast({ type: 'catalog.changed', scopes: ['catalog'], ...extra })
  }

  return {
    publish,
    publishMany,
    closeUser,
    subscribe,
    publishToAdmins,
    broadcast,
    publishCatalogChanged,
    clientCount: () => clients.size,
  }
}

export const realtime = createHub()
