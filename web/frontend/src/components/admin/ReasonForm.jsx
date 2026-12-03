import { useState } from 'react'
import Button from '../Button'
import Field from '../Field'
import './admin.css'

/** Форма блокировки с обязательной причиной (минимум 5 символов). */
export default function ReasonForm({ title, submitLabel, onSubmit, onCancel }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (event) => {
    event.preventDefault()
    const text = reason.trim()
    if (text.length < 5) {
      setError('Укажите причину — не короче 5 символов')
      return
    }
    onSubmit(text)
  }

  return (
    <form className="reason" onSubmit={handleSubmit} noValidate>
      <Field
        label={title}
        multiline
        rows={2}
        maxLength={1000}
        autoFocus
        placeholder="Например, нарушение правил платформы"
        value={reason}
        error={error}
        onChange={(event) => {
          setReason(event.target.value)
          if (error) setError('')
        }}
      />
      <div className="reason__actions">
        <Button kind="dark" size="sm" type="submit">
          {submitLabel}
        </Button>
        <Button kind="secondary" size="sm" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  )
}
