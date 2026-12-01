import { useState } from 'react'
import './ConfirmButton.css'

/**
 * Опасное действие с подтверждением на месте: «Удалить» → «Удалить? Да / Нет».
 * Вместо диалога браузера — доступно с клавиатуры и не блокирует страницу.
 */
export default function ConfirmButton({
  label = 'Удалить',
  question = 'Точно?',
  confirmLabel = 'Да',
  onConfirm,
  disabled = false,
  ariaLabel,
  className = '',
}) {
  const [asking, setAsking] = useState(false)

  if (asking) {
    return (
      <span className={`confirm ${className}`} role="group" aria-label={question}>
        <span className="confirm__question">{question}</span>
        <button
          type="button"
          className="confirm__btn confirm__btn--yes"
          onClick={() => {
            setAsking(false)
            onConfirm()
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" className="confirm__btn" onClick={() => setAsking(false)}>
          Нет
        </button>
      </span>
    )
  }

  return (
    <button
      type="button"
      className={`confirm__trigger ${className}`}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => setAsking(true)}
    >
      {label}
    </button>
  )
}
