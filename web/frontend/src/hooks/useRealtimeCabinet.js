import { useEffect, useRef } from 'react'
import { toNotification } from '../api/mappers'
import { useRealtime } from '../context/useRealtime'

const RELOAD_DEBOUNCE_MS = 400

/**
 * Подписка кабинета на SSE: live-уведомления + debounced reload по scopes.
 * @param {{
 *   enabled: boolean,
 *   reload: () => Promise<unknown> | unknown,
 *   applyNotification?: (item: object) => void,
 *   acceptScopes?: string[],
 * }} options
 */
export function useRealtimeCabinet({ enabled, reload, applyNotification, acceptScopes }) {
  const { subscribe } = useRealtime()
  const reloadRef = useRef(reload)
  const applyRef = useRef(applyNotification)
  const scopesRef = useRef(acceptScopes)
  reloadRef.current = reload
  applyRef.current = applyNotification
  scopesRef.current = acceptScopes

  useEffect(() => {
    if (!enabled) return undefined

    let timer = null
    const scheduleReload = () => {
      if (timer != null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        void reloadRef.current?.()
      }, RELOAD_DEBOUNCE_MS)
    }

    const matches = (scopes) => {
      const accepted = scopesRef.current
      if (!accepted || accepted.length === 0) return true
      if (!scopes || scopes.length === 0) return true
      return scopes.some((scope) => accepted.includes(scope))
    }

    const unsubscribe = subscribe((event) => {
      if (!event || typeof event !== 'object') return

      if (event.type === 'notification' && event.item) {
        applyRef.current?.(toNotification(event.item))
        if (matches(event.scopes)) scheduleReload()
        return
      }

      if (event.type === 'invalidate' || event.type === 'course.changed' || event.type === 'catalog.changed') {
        if (matches(event.scopes)) scheduleReload()
      }
    })

    return () => {
      unsubscribe()
      if (timer != null) clearTimeout(timer)
    }
  }, [enabled, subscribe])
}
