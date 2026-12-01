import { useState } from 'react'
import Button from '../Button'
import './admin.css'

/**
 * Кнопка с подтверждением на месте: «Блок» → «Заблокировать? Да / Нет».
 * Не использует диалоги браузера: работает с клавиатуры и не блокирует страницу.
 */
export default function ConfirmAction({
  label,
  question,
  confirmLabel = 'Да',
  kind = 'danger',
  ariaLabel,
  disabled = false,
  onConfirm,
}) {
  const [asking, setAsking] = useState(false)

  if (asking) {
    return (
      <span className="cact" role="group" aria-label={question}>
        <span className="cact__question">{question}</span>
        <Button
          kind={kind}
          size="sm"
          autoFocus
          onClick={() => {
            setAsking(false)
            onConfirm()
          }}
        >
          {confirmLabel}
        </Button>
        <Button kind="ghost" size="sm" onClick={() => setAsking(false)}>
          Нет
        </Button>
      </span>
    )
  }

  return (
    <Button kind={kind} size="sm" aria-label={ariaLabel} disabled={disabled} onClick={() => setAsking(true)}>
      {label}
    </Button>
  )
}
