import { useCallback, useEffect, useState } from 'react'
import { useRealtime } from '../context/useRealtime'
import { fetchAllCatalogCourses, fetchCategories } from './catalog'

let cache = null
let inflight = null
/** Увеличивается при invalidate — ответы старых запросов не должны снова заполнять кэш. */
let generation = 0
const listeners = new Set()

const CATALOG_CHANNEL = 'eduspace-catalog'

function notify() {
  listeners.forEach((fn) => fn())
}

function resetCatalogCache() {
  cache = null
  generation += 1
  inflight = null
  notify()
}

function postCatalogInvalidate() {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(CATALOG_CHANNEL)
    channel.postMessage({ type: 'catalog.invalidate' })
    channel.close()
  } catch {
    // BroadcastChannel недоступен — SSE всё равно доставит событие
  }
}

/** Сбрасывает кэш каталога после изменений курсов/категорий преподавателем или администратором. */
export function invalidateCatalogCache({ broadcast = true } = {}) {
  resetCatalogCache()
  if (broadcast) postCatalogInvalidate()
}

function isCatalogRealtimeEvent(event) {
  if (!event || typeof event !== 'object') return false
  if (event.type === 'catalog.changed') return true
  if (event.type === 'invalidate') {
    const scopes = event.scopes
    if (!scopes || scopes.length === 0) return true
    return scopes.includes('catalog')
  }
  return false
}

async function fetchCatalogSnapshot() {
  const [categoryItems, courses] = await Promise.all([fetchCategories(), fetchAllCatalogCourses()])
  return {
    categoryItems,
    categories: categoryItems.map((item) => item.name),
    courses,
  }
}

/**
 * Загрузка каталога с учётом generation: после invalidate не переиспользуем старый inflight
 * и не принимаем ответ, начатый до сброса кэша.
 */
async function loadCatalog() {
  const started = generation
  if (!inflight) {
    const pending = fetchCatalogSnapshot()
    inflight = pending
    pending.finally(() => {
      if (inflight === pending) inflight = null
    })
  }
  const data = await inflight
  if (started !== generation) return loadCatalog()
  return data
}

/** Публичный каталог из /api/categories и /api/courses: { categories, categoryItems, courses, loading, error, reload }. */
export function useCatalog() {
  const { subscribe } = useRealtime()
  const [state, setState] = useState(() => ({ data: cache, error: '', loading: !cache }))

  const load = useCallback(async ({ silent = false } = {}) => {
    const started = generation
    if (!silent) setState((prev) => ({ ...prev, loading: !prev.data, error: '' }))
    try {
      const data = await loadCatalog()
      if (started !== generation) return
      cache = data
      setState({ data, error: '', loading: false })
    } catch (error) {
      if (started !== generation) return
      setState((prev) => ({ ...prev, loading: false, error: prev.data ? '' : error.message }))
    }
  }, [])

  useEffect(() => {
    let active = true
    const startedAtMount = generation

    const run = async ({ silent = false } = {}) => {
      const started = generation
      if (!silent && active) setState((prev) => ({ ...prev, loading: !prev.data, error: '' }))
      try {
        const data = await loadCatalog()
        // Не писать в module-cache ответ, устаревший из‑за invalidate или размонтирования.
        if (started !== generation) return
        cache = data
        if (active) setState({ data, error: '', loading: false })
      } catch (error) {
        if (started !== generation || !active) return
        setState((prev) => ({ ...prev, loading: false, error: prev.data ? '' : error.message }))
      }
    }

    const onInvalidate = () => {
      void run({ silent: false })
    }
    listeners.add(onInvalidate)
    // Всегда сверяемся с API при монтировании: иначе после админ-rename в другой вкладке
    // или из‑за гонки inflight остаются seed/старые названия в фильтрах.
    void run({ silent: Boolean(cache) && startedAtMount === generation })
    return () => {
      active = false
      listeners.delete(onInvalidate)
    }
  }, [])

  // SSE: админ/преподаватель в другом окне изменил категории или курсы
  useEffect(() => {
    return subscribe((event) => {
      if (!isCatalogRealtimeEvent(event)) return
      invalidateCatalogCache({ broadcast: false })
    })
  }, [subscribe])

  // То же origin: локальный invalidate из админки/кабинета преподавателя
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const channel = new BroadcastChannel(CATALOG_CHANNEL)
    channel.onmessage = (message) => {
      if (message?.data?.type !== 'catalog.invalidate') return
      invalidateCatalogCache({ broadcast: false })
    }
    return () => channel.close()
  }, [])

  return {
    categories: state.data?.categories ?? [],
    categoryItems: state.data?.categoryItems ?? [],
    courses: state.data?.courses ?? [],
    loading: state.loading,
    error: state.error,
    reload: () => load({ silent: false }),
  }
}
