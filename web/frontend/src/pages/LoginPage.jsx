import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import Button from '../components/Button'
import Check from '../components/Check'
import Field from '../components/Field'
import { useAuth } from '../context/useAuth'
import { ADMIN_EMAIL, DEMO_EMAIL, DEMO_PASSWORD, TEACHER_EMAIL, TEACHER_PASSWORD } from '../utils/demoAccounts'
import { homePathFor } from '../utils/roles'
import { validateEmail } from '../utils/validation'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, login, notice, clearNotice } = useAuth()
  const from = location.state?.from
  const [values, setValues] = useState({ email: '', password: '', remember: true })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const setValue = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const nextErrors = {
      email: validateEmail(values.email),
      // при входе проверяем только, что пароль введён: правила сложности — для регистрации
      password: values.password ? '' : 'Введите пароль',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    setFormError('')
    clearNotice()
    setSubmitting(true)
    const result = await login(values.email, values.password, values.remember)
    setSubmitting(false)
    if (!result.ok) {
      // сообщения о полях — только из ответа API; неверные данные и прочие ошибки — общим сообщением
      const fieldErrors = {}
      if (result.fields?.email) fieldErrors.email = result.fields.email
      if (result.fields?.password) fieldErrors.password = result.fields.password
      setErrors(fieldErrors)
      setFormError(Object.keys(fieldErrors).length > 0 ? '' : result.error)
      return
    }
    // чужой роли вернёт на её главный экран защита маршрутов
    navigate(from ?? homePathFor(result.user.role), { replace: true })
  }

  const fillDemo = (email, password) => () => {
    setValues((prev) => ({ ...prev, email, password }))
    setErrors({})
    setFormError('')
  }

  if (user) return <Navigate to={from ?? homePathFor(user.role)} replace />

  return (
    <AuthLayout>
      <form className="auth-form auth-form--top" onSubmit={handleSubmit} noValidate>
        <h1 className="auth-form__title">С возвращением</h1>

        {notice && (
          <p className="auth-form__error" role="alert">
            {notice}
          </p>
        )}

        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="name@example.com"
          value={values.email}
          onChange={setValue('email')}
          error={errors.email}
        />
        <Field
          label="Пароль"
          type="password"
          name="password"
          autoComplete="current-password"
          value={values.password}
          onChange={setValue('password')}
          error={errors.password}
        />

        <div className="auth-form__between">
          <Check
            className="auth-form__remember"
            name="remember"
            checked={values.remember}
            onChange={setValue('remember')}
          >
            Запомнить меня
          </Check>
          <Link to="/forgot-password" className="auth-form__link">
            Забыли пароль?
          </Link>
        </div>

        {location.state?.passwordReset && (
          <p className="auth-form__success" role="status">
            Пароль обновлён. Войдите с новым паролем.
          </p>
        )}

        {formError && (
          <p className="auth-form__error" role="alert">
            {formError}
          </p>
        )}

        <Button kind="dark" full type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Входим…' : 'Войти'}
        </Button>

        <div className="auth-form__bottom">
          <div className="auth-form__demo">
            Демо-вход:{' '}
            <button
              type="button"
              className="auth-form__link auth-form__link--soft"
              onClick={fillDemo(DEMO_EMAIL, DEMO_PASSWORD)}
            >
              заполнить данные студента
            </button>
            {' — '}
            <button
              type="button"
              className="auth-form__link auth-form__link--soft"
              onClick={fillDemo(TEACHER_EMAIL, TEACHER_PASSWORD)}
            >
              преподавателя
            </button>
            {' — '}
            <button
              type="button"
              className="auth-form__link auth-form__link--soft"
              onClick={fillDemo(ADMIN_EMAIL, DEMO_PASSWORD)}
            >
              администратора
            </button>
            <div className="auth-form__demo-data">
              {DEMO_EMAIL} — {TEACHER_EMAIL} — {ADMIN_EMAIL} — пароль {DEMO_PASSWORD}
            </div>
          </div>

          <div className="auth-form__switch">
            Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
          </div>
        </div>
      </form>
    </AuthLayout>
  )
}