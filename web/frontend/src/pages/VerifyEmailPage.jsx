import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/http'
import AuthLayout from '../components/AuthLayout'
import Button from '../components/Button'
import Field from '../components/Field'
import { validateEmail } from '../utils/validation'

export default function VerifyEmailPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = useMemo(() => (searchParams.get('token') || '').trim(), [searchParams])

  const [status, setStatus] = useState(token ? 'loading' : 'idle')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [resendDone, setResendDone] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!token) return undefined
    let active = true
    ;(async () => {
      try {
        const data = await api.post('/api/auth/verify-email', { token }, { auth: false })
        if (!active) return
        setStatus('ok')
        setMessage(data.message || 'Email подтверждён. Теперь можно войти')
      } catch (error) {
        if (!active) return
        setStatus('error')
        setMessage(
          error.code === 'VERIFY_TOKEN_INVALID' || error.fields?.token
            ? error.fields?.token || error.message || 'Ссылка для подтверждения email недействительна или устарела'
            : error.message || 'Не удалось подтвердить email. Попробуйте позже.',
        )
      }
    })()
    return () => {
      active = false
    }
  }, [token])

  const handleResend = async (event) => {
    event.preventDefault()
    if (submitting) return

    const emailError = validateEmail(email)
    setErrors({ email: emailError })
    if (emailError) return

    setFormError('')
    setResendDone('')
    setSubmitting(true)
    try {
      const data = await api.post('/api/auth/resend-verification', { email: email.trim() }, { auth: false })
      setResendDone(data.message || 'Если аккаунт с таким email существует и ещё не подтверждён, мы отправили письмо')
    } catch (error) {
      if (error.fields?.email) {
        setErrors({ email: error.fields.email })
      } else if (error.status === 429) {
        const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null
        setFormError(minutes ? `Слишком много попыток. Повторите через ${minutes} мин.` : 'Слишком много попыток. Повторите позже.')
      } else {
        setFormError(error.message || 'Не удалось отправить письмо. Попробуйте позже.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="auth-form auth-form--top">
        <h1 className="auth-form__title">Подтверждение email</h1>

        {status === 'loading' && (
          <p className="auth-form__hint" role="status">
            Проверяем ссылку…
          </p>
        )}

        {status === 'ok' && (
          <>
            <p className="auth-form__success" role="status">
              {message}
            </p>
            <Button kind="dark" full type="button" onClick={() => navigate('/login', { replace: true, state: { emailVerified: true } })}>
              Войти
            </Button>
          </>
        )}

        {(status === 'error' || status === 'idle') && (
          <>
            {status === 'error' && (
              <p className="auth-form__error" role="alert">
                {message}
              </p>
            )}
            {status === 'idle' && (
              <p className="auth-form__hint">
                В ссылке нет токена. Запросите письмо снова — мы отправим новую ссылку, если аккаунт ещё не подтверждён.
              </p>
            )}

            <form onSubmit={handleResend} noValidate>
              <Field
                label="Email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (errors.email) setErrors({})
                  setFormError('')
                  setResendDone('')
                }}
                error={errors.email}
              />

              {resendDone && (
                <p className="auth-form__success" role="status">
                  {resendDone}
                </p>
              )}
              {formError && (
                <p className="auth-form__error" role="alert">
                  {formError}
                </p>
              )}

              <Button kind="dark" full type="submit" disabled={submitting} aria-busy={submitting}>
                {submitting ? 'Отправляем…' : 'Отправить письмо снова'}
              </Button>
            </form>
          </>
        )}

        <div className="auth-form__bottom">
          <div className="auth-form__switch">
            <Link to="/login">Ко входу</Link>
          </div>
        </div>
      </div>
    </AuthLayout>
  )
}
