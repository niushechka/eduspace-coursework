import { useId, useState } from 'react'
import './Field.css'

function EyeIcon({ off }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  )
}

/**
 * Текстовое поле с подписью, подсказкой и сообщением об ошибке.
 * `multiline` — многострочное поле (textarea).
 * Для type="password" справа внутри поля показывается кнопка «показать/скрыть пароль».
 */
export default function Field({
  label,
  error,
  hint,
  multiline = false,
  className = '',
  rows = 4,
  type,
  ...inputProps
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const Control = multiline ? 'textarea' : 'input'
  const isPassword = !multiline && type === 'password'
  const controlProps = multiline ? { rows, ...inputProps } : { ...inputProps, type: isPassword && visible ? 'text' : type }
  const inputClass = [
    'field__input',
    error && 'field__input--error',
    isPassword && 'field__input--password',
  ]
    .filter(Boolean)
    .join(' ')

  const control = (
    <Control
      id={id}
      className={inputClass}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      {...controlProps}
    />
  )

  return (
    <div className={`field ${className}`}>
      {label && (
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
      )}
      {isPassword ? (
        <div className="field__control">
          {control}
          <button
            type="button"
            className="field__toggle"
            aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
            aria-pressed={visible}
            onClick={() => setVisible((v) => !v)}
          >
            <EyeIcon off={visible} />
          </button>
        </div>
      ) : (
        control
      )}
      {error && (
        <span className="field__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
      {hint && !error && (
        <span className="field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  )
}
