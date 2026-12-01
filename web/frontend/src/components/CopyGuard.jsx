import { useEffect, useRef, useState } from 'react'
import { canRecordCopy } from '../utils/proctoring'
import './CopyGuard.css'

const TOAST_MS = 2500
// Ctrl/Cmd + буква: копирование, вырезание, вставка, «выделить всё» — считаются попыткой копирования
const COPY_KEYS = new Set(['c', 'x', 'v', 'a'])
// просто блокируем: печать, сохранение, исходный код
const BLOCKED_KEYS = new Set(['p', 's', 'u'])

const isEditable = (target) =>
  target instanceof Element && Boolean(target.closest('input:not([type=radio]):not([type=checkbox]), textarea, [contenteditable=true]'))

/**
 * Защита области теста от копирования: запрет выделения, copy/cut/paste, контекстного меню,
 * перетаскивания и горячих клавиш. Браузер не позволяет запретить это полностью (скриншоты, второе
 * устройство, DevTools из меню), поэтому защита — барьер и источник предупреждений, а не гарантия.
 * onAttempt(kind) вызывается не чаще раза в 2 с; студенту показывается краткий тост.
 * global — слушать клавиатуру и буфер на всём документе (экран прохождения теста).
 */
export default function CopyGuard({ className = '', global = false, onAttempt, children }) {
  const rootRef = useRef(null)
  const lastRef = useRef(null)
  const onAttemptRef = useRef(onAttempt)
  const [toast, setToast] = useState('')

  useEffect(() => {
    onAttemptRef.current = onAttempt
  }, [onAttempt])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const scope = global ? document : root
    let timer = 0

    const notify = (kind, record = true) => {
      setToast('Копирование на тесте запрещено')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setToast(''), TOAST_MS)
      if (!record) return
      const now = Date.now()
      if (canRecordCopy(lastRef.current, now)) {
        lastRef.current = now
        onAttemptRef.current?.(kind)
      }
    }

    const block = (kind) => (event) => {
      // в поле ответа печатать можно, а вставка запрещена
      if (isEditable(event.target) && kind !== 'paste' && kind !== 'drop') return
      event.preventDefault()
      notify(kind)
    }
    const onCopy = block('copy')
    const onCut = block('cut')
    const onPaste = block('paste')
    const onContext = block('contextmenu')
    const onDragStart = block('dragstart')
    const onDrop = block('drop')
    const onSelectStart = (event) => {
      if (!isEditable(event.target)) event.preventDefault()
    }

    const onKeyDown = (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const mod = event.ctrlKey || event.metaKey
      const editable = isEditable(event.target)
      if (mod && !event.shiftKey && !event.altKey && COPY_KEYS.has(key)) {
        // в поле ответа можно копировать/выделять свой текст, но не вставлять
        if (editable && key !== 'v') return
        event.preventDefault()
        notify('hotkey')
      } else if (mod && !event.altKey && BLOCKED_KEYS.has(key)) {
        event.preventDefault()
        notify('hotkey', false)
      } else if (key === 'F12' || (mod && event.shiftKey && ['i', 'j', 'c'].includes(key))) {
        event.preventDefault()
        notify('hotkey', false)
      }
    }
    // PrintScreen нельзя отменить — только зафиксировать предупреждение
    const onKeyUp = (event) => {
      if (event.key === 'PrintScreen') notify('screenshot')
    }

    scope.addEventListener('copy', onCopy)
    scope.addEventListener('cut', onCut)
    scope.addEventListener('paste', onPaste)
    scope.addEventListener('contextmenu', onContext)
    scope.addEventListener('dragstart', onDragStart)
    scope.addEventListener('drop', onDrop)
    scope.addEventListener('selectstart', onSelectStart)
    scope.addEventListener('keydown', onKeyDown, true)
    scope.addEventListener('keyup', onKeyUp)
    return () => {
      window.clearTimeout(timer)
      scope.removeEventListener('copy', onCopy)
      scope.removeEventListener('cut', onCut)
      scope.removeEventListener('paste', onPaste)
      scope.removeEventListener('contextmenu', onContext)
      scope.removeEventListener('dragstart', onDragStart)
      scope.removeEventListener('drop', onDrop)
      scope.removeEventListener('selectstart', onSelectStart)
      scope.removeEventListener('keydown', onKeyDown, true)
      scope.removeEventListener('keyup', onKeyUp)
    }
  }, [global])

  return (
    <div ref={rootRef} className={`guard ${className}`.trim()}>
      {children}
      <div className="guard__toast" role="status">
        {toast}
      </div>
    </div>
  )
}
