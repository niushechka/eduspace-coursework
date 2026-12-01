import { useCallback, useEffect, useState } from 'react'
import { fetchAllCatalogCourses, fetchCategories } from './catalog'

let cache = null
let inflight = null
const listeners = new Set()

function notify() {
  listeners.forEach((fn) => fn())
}

/** Сбрасывает кэш каталога после изменений курсов/категорий преподавателем или администратором. */
export function invalidateCatalogCache() {
  cache = null
  notify()
}

async function loadCatalog() {
  if (!inflight) {
    inflight = Promise.all([fetchCategories(), fetchAllCatalogCourses()])
      .then(([categoryItems, courses]) => ({
        categoryItems,
        categories: categoryItems.map((item) => item.name),
        courses,
      }))
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

/** Публичный каталог из /api/categories и /api/courses: { categories, categoryItems, courses, loading, error, reload }. */
export function useCatalog() {
  const [state, setState] = useState(() => ({ data: cache, error: '', loading: !cache }))

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setState((prev) => ({ ...prev, loading: !prev.data, error: '' }))
    try {
      const data = await loadCatalog()
      cache = data
      setState({ data, error: '', loading: false })
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, error: prev.data ? '' : error.message }))
    }
  }, [])

  useEffect(() => {
    let active = true
    const run = async () => {
      try {
        const data = await loadCatalog()
        cache = data
        if (active) setState({ data, error: '', loading: false })
      } catch (error) {
        if (active) setState((prev) => ({ ...prev, loading: false, error: prev.data ? '' : error.message }))
      }
    }
    const onInvalidate = () => {
      void run()
    }
    listeners.add(onInvalidate)
    if (!cache) void run()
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
