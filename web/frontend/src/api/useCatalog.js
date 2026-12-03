import { useCallback, useEffect, useState } from 'react'
import { fetchAllCatalogCourses, fetchCategories } from './catalog'

let cache = null
let inflight = null
/** Увеличивается при invalidate — ответы старых запросов не должны снова заполнять кэш. */
let generation = 0
const listeners = new Set()

function notify() {
  listeners.forEach((fn) => fn())
}

/** Сбрасывает кэш каталога после изменений курсов/категорий преподавателем или администратором. */
export function invalidateCatalogCache() {
  cache = null
  generation += 1
  inflight = null
  notify()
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

  return {
    categories: state.data?.categories ?? [],
    categoryItems: state.data?.categoryItems ?? [],
    courses: state.data?.courses ?? [],
    loading: state.loading,
    error: state.error,
    reload: () => load({ silent: false }),
  }
}
