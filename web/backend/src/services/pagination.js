/** Разбор ?page= из query (минимум 1). */
export function parsePage(query, { fallback = 1 } = {}) {
  return Math.max(1, Number.parseInt(query.page, 10) || fallback)
}

/** Разбор ?limit= / ?perPage= (в диапазоне 1…max). */
export function parseLimit(query, { fallback = 20, max = 100, key = 'limit' } = {}) {
  return Math.min(max, Math.max(1, Number.parseInt(query[key], 10) || fallback))
}
