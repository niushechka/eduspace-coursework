import { useEffect, useRef, useState } from 'react'
import Button from '../../components/Button'
import Check from '../../components/Check'
import './TestRulesDialog.css'

const TEST_RULES = [
  'Нельзя копировать текст и вставлять его в ответы.',
  'Нельзя переключаться между вкладками и окнами браузера.',
  'Нельзя пользоваться ИИ-ассистентами, поисковиками, переводчиками и чужими подсказками.',
  'Нельзя делать скриншоты и записывать экран.',
  'Нельзя обращаться за помощью к другим людям.',
  'Нарушения фиксируются и видны преподавателю. Попытка с нарушением не засчитывается.',
]

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/** Модальное окно с правилами перед стартом теста. Тест запускается только после согласия. */
export default function TestRulesDialog({ title, facts, onCancel, onConfirm }) {
  const [agreed, setAgreed] = useState(false)
  const dialogRef = useRef(null)
  const cancelRef = useRef(onCancel)

  useEffect(() => {
    cancelRef.current = onCancel
  }, [onCancel])

  // Фокус внутрь окна и возврат на кнопку, открывшую его
  useEffect(() => {
    const opener = document.activeElement
    const first = dialogRef.current?.querySelector(FOCUSABLE)
    first?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      cancelRef.current()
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
    <div className="rules-overlay" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <div
        ref={dialogRef}
        className="rules-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        onKeyDown={onKeyDown}
      >
        <h2 id="rules-title" className="rules-dialog__title">
          Правила прохождения теста
        </h2>
        <p className="rules-dialog__sub">{title}</p>

        {facts.length > 0 && (
          <ul className="rules-dialog__facts" aria-label="Условия теста">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}

        <ul className="rules-dialog__list">
          {TEST_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>

        <Check checked={agreed} onChange={(event) => setAgreed(event.target.checked)}>
          Я прочитал(а) правила и согласен(на)
        </Check>

        <div className="rules-dialog__actions">
          <Button kind="secondary" onClick={onCancel}>
            Отмена
          </Button>
          <Button kind="dark" disabled={!agreed} onClick={onConfirm}>
            Начать тест
          </Button>
        </div>
      </div>
    </div>
  )
}
