import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/http'
import AuthLayout from '../components/AuthLayout'
import Button from '../components/Button'
import Field from '../components/Field'
import { validateEmail } from '../utils/validation'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [doneMessage, setDoneMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleChange = (event) => {
    setEmail(event.target.value)
    if (errors.email) setErrors({})
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const emailError = validateEmail(email)
    setErrors({ email: emailError })
    if (emailError) return

    setFormError('')
    setSubmitting(true)
    try {
      const data = await api.post('/api/auth/forgot-password', { email: email.trim() }, { auth: false })
      setDoneMessage(data.message || 'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля')
    } catch (error) {
      if (error.fields?.email) {
        setErrors({ email: error.fields.email })
        setFormError('')
      } else if (error.status === 429) {
        const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null
        setFormError(minutes ? `Слишком много попыток. Повторите через ${minutes} мин.` : 'Слишком много попыток. Повторите позже.')
      } else {
        setFormError(error.message || 'Не удалось отправить запрос. Попробуйте позже.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <form className="auth-form auth-form--top" onSubmit={handleSubmit} noValidate>
        <h1 className="auth-form__title">Забыли пароль?</h1>
        <p className="auth-form__hint">
          Укажите email учётной записи — мы отправим ссылку для сброса пароля, если такой аккаунт есть.
        </p>

        {doneMessage ? (
          <p className="auth-form__success" role="status">
            {doneMessage}
          </p>
        ) : (
          <>
            <Field
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={handleChange}
              error={errors.email}
            />

            {formError && (
              <p className="auth-form__error" role="alert">
                {formError}
              </p>
            )}

            <Button kind="dark" full type="submit" disabled={submitting} aria-busy={submitting}>
              {submitting ? 'Отправляем…' : 'Отправить ссылку'}
            </Button>
          </>
        )}

        <div className="auth-form__bottom">
          <div className="auth-form__switch">
            <Link to="/login">Вернуться ко входу</Link>
          </div>
        </div>
      </form>
    </AuthLayout>
  )
}
