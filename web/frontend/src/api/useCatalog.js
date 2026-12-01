import { useCallback, useEffect, useState } from 'react'
import { api } from './http'
import { toCatalogCourse } from './mappers'

// Каталог открыт всем и меняется редко — кэшируем ответ на время жизни страницы.
let cache = null

async function loadCatalog() {
  const [categories, courses] = await Promise.all([
    api.get('/api/categories', { auth: false }),
    api.get('/api/courses', { auth: false }),
  ])
  return {
    categories: categories.items.map((item) => item.name),
    courses: courses.items.map(toCatalogCourse),
  }
}

/** Публичный каталог из /api/categories и /api/courses: { categories, courses, loading, error, reload }. */
export function useCatalog() {
  const [state, setState] = useState(() => ({ data: cache, error: '', loading: !cache }))

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: '' }))
    try {
      cache = await loadCatalog()
      setState({ data: cache, error: '', loading: false })
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, error: error.message }))
    }
  }, [])

  useEffect(() => {
    if (!cache) load()
  }, [load])

  return {
    categories: state.data?.categories ?? [],
    courses: state.data?.courses ?? [],
    loading: state.loading,
    error: state.error,
    reload: load,
  }
}
