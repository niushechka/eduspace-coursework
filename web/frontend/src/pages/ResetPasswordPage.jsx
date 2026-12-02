import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/http'
import AuthLayout from '../components/AuthLayout'
import Button from '../components/Button'
import Field from '../components/Field'
import { validatePassword, validatePasswordConfirm } from '../utils/validation'

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = useMemo(() => (searchParams.get('token') || '').trim(), [searchParams])

  const [values, setValues] = useState({ password: '', passwordConfirm: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
    if ((name === 'password' || name === 'passwordConfirm') && errors.passwordConfirm) {
      setErrors((prev) => ({ ...prev, passwordConfirm: '' }))
    }
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    if (!token) {
      setFormError('Ссылка для сброса пароля недействительна или устарела')
      return
    }

    const nextErrors = {
      password: validatePassword(values.password),
      passwordConfirm: validatePasswordConfirm(values.password, values.passwordConfirm),
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    setFormError('')
    setSubmitting(true)
    try {
      await api.post(
        '/api/auth/reset-password',
        { token, password: values.password },
        { auth: false },
      )
      navigate('/login', { replace: true, state: { passwordReset: true } })
    } catch (error) {
      const fieldErrors = {}
      if (error.fields?.password) fieldErrors.password = error.fields.password
      if (error.fields?.token) {
        setFormError(error.fields.token)
      } else if (error.code === 'RESET_TOKEN_INVALID') {
        setFormError(error.message || 'Ссылка для сброса пароля недействительна или устарела')
      } else if (error.status === 429) {
        const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null
        setFormError(minutes ? `Слишком много попыток. Повторите через ${minutes} мин.` : 'Слишком много попыток. Повторите позже.')
      } else if (Object.keys(fieldErrors).length === 0) {
        setFormError(error.message || 'Не удалось сменить пароль. Попробуйте позже.')
      }
      setErrors(fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <form className="auth-form auth-form--top" onSubmit={handleSubmit} noValidate>
        <h1 className="auth-form__title">Новый пароль</h1>
        <p className="auth-form__hint">Придумайте новый пароль для входа в EduSpace.</p>

        {!token && (
          <p className="auth-form__error" role="alert">
            В ссылке нет токена сброса. Запросите новую ссылку на странице «Забыли пароль?».
          </p>
        )}

        <Field
          label="Новый пароль"
          type="password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={setValue('password')}
          error={errors.password}
        />
        <Field
          label="Повторите пароль"
          type="password"
          name="passwordConfirm"
          autoComplete="new-password"
          value={values.passwordConfirm}
          onChange={setValue('passwordConfirm')}
          error={errors.passwordConfirm}
        />

        {formError && (
          <p className="auth-form__error" role="alert">
            {formError}
          </p>
        )}

        <Button kind="dark" full type="submit" disabled={submitting || !token} aria-busy={submitting}>
          {submitting ? 'Сохраняем…' : 'Сохранить пароль'}
        </Button>

        <div className="auth-form__bottom">
          <div className="auth-form__switch">
            <Link to="/forgot-password">Запросить ссылку снова</Link>
            {' · '}
            <Link to="/login">Ко входу</Link>
          </div>
        </div>
      </form>
    </AuthLayout>
  )
}
