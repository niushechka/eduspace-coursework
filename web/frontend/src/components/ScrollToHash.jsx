import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const MAX_WAIT_MS = 500
const RETRY_STEP_MS = 50

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Плавная прокрутка к якорю (#id) при навигации и сброс прокрутки при смене страницы.
 * Должен рендериться внутри Router.
 */
export default function ScrollToHash() {
  const { pathname, hash, key } = useLocation()
  const navigationType = useNavigationType()
  const prevPathname = useRef(null)

  useEffect(() => {
    const isFirstRender = prevPathname.current === null
    const pathChanged = prevPathname.current !== pathname
    prevPathname.current = pathname

    if (!hash) {
      // Без хэша: наверх только при смене страницы; «назад/вперёд» и первую загрузку не трогаем
      if (pathChanged && !isFirstRender && navigationType !== 'POP') {
        // 'instant' перебивает глобальный scroll-behavior: smooth
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      }
      return undefined
    }

    let id = hash.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      // оставляем как есть
    }

    const behavior = prefersReducedMotion() ? 'auto' : 'smooth'
    const startedAt = performance.now()
    let timer

    const tryScroll = () => {
      const el = document.getElementById(id)
      if (el) {
        el.scrollIntoView({ behavior, block: 'start' })
        return
      }
      if (performance.now() - startedAt < MAX_WAIT_MS) {
        timer = setTimeout(() => requestAnimationFrame(tryScroll), RETRY_STEP_MS)
      }
    }

    // Ждём кадр, чтобы страница успела отрисоваться
    const raf = requestAnimationFrame(tryScroll)

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
    // key меняется и при повторном клике по той же хэш-ссылке
  }, [pathname, hash, key, navigationType])

  return null
}
