import { useEffect, useRef } from 'react'
import Button from './Button'
import './ConfirmDialog.css'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/**
 * Простое модальное подтверждение (паттерн ContactDialog / TestRulesDialog).
 * Закрытие — Esc, клик по затемнению, «Отмена».
 */
export default function ConfirmDialog({
  title,
  message,
  children,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  confirmKind = 'dark',
  busy = false,
  busyLabel = 'Подождите…',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null)
  const cancelRef = useRef(onCancel)

  useEffect(() => {
    cancelRef.current = onCancel
  }, [onCancel])

  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.querySelector(FOCUSABLE)?.focus()
    const { overflow, paddingRight } = document.body.style
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`
    return () => {
      document.body.style.overflow = overflow
      document.body.style.paddingRight = paddingRight
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (!busy) cancelRef.current()
      return
    }
    if (event.key !== 'Tab') return
    const nodes = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
    if (nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="confirm-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && !busy && onCancel()}
    >
      <div
        ref={dialogRef}
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={message ? 'confirm-dialog-message' : undefined}
        onKeyDown={onKeyDown}
      >
        <h2 id="confirm-dialog-title" className="confirm-dialog__title">
          {title}
        </h2>
        {message ? (
          <p id="confirm-dialog-message" className="confirm-dialog__message">
            {message}
          </p>
        ) : null}
        {children ? <div className="confirm-dialog__body">{children}</div> : null}
        <div className="confirm-dialog__actions">
          <Button kind="secondary" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button kind={confirmKind} disabled={busy} aria-busy={busy} onClick={onConfirm}>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
