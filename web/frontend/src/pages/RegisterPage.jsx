import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import Button from '../components/Button'
import Check from '../components/Check'
import Field from '../components/Field'
import { useAuth } from '../context/useAuth'
import { homePathFor } from '../utils/roles'
import {
  sanitizePersonName,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
  validatePersonName,
} from '../utils/validation'

const NAME_FIELDS = ['firstName', 'lastName', 'middleName']

const ROLES = [
  { value: 'student', title: 'Студент', description: 'После подтверждения email' },
  { value: 'teacher', title: 'Преподаватель', description: 'После email и проверки администратором' },
]

const roleFromSearch = (params) => (params.get('role') === 'teacher' ? 'teacher' : 'student')

export default function RegisterPage() {
  const navigate = useNavigate()
  const { user, register } = useAuth()
  const [searchParams] = useSearchParams()

  const [values, setValues] = useState({
    firstName: '',
    lastName: '',
    middleName: '',
    email: '',
    password: '',
    passwordConfirm: '',
    role: roleFromSearch(searchParams),
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [checkEmail, setCheckEmail] = useState('')

  // CTA «Я преподаватель» / «Стать преподавателем» → /register?role=teacher
  useEffect(() => {
    if (searchParams.get('role') !== 'teacher') return
    setValues((prev) => (prev.role === 'teacher' ? prev : { ...prev, role: 'teacher' }))
  }, [searchParams])

  const setValue = (name) => (event) => {
    let { value } = event.target
    if (NAME_FIELDS.includes(name)) value = sanitizePersonName(value)
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
    // ошибка совпадения паролей сбрасывается при изменении любого из двух полей
    if ((name === 'password' || name === 'passwordConfirm') && errors.passwordConfirm) {
      setErrors((prev) => ({ ...prev, passwordConfirm: '' }))
    }
    setFormError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const nextErrors = {
      firstName: validatePersonName(values.firstName, { emptyMessage: 'Введите имя', label: 'Имя' }),
      lastName: validatePersonName(values.lastName, { emptyMessage: 'Введите фамилию', label: 'Фамилия' }),
      middleName: validatePersonName(values.middleName, { required: false, label: 'Отчество' }),
      email: validateEmail(values.email),
      password: validatePassword(values.password),
      passwordConfirm: validatePasswordConfirm(values.password, values.passwordConfirm),
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    setFormError('')
    setSubmitting(true)
    const result = await register(values)
    setSubmitting(false)
    if (!result.ok) {
      // ошибки полей из ответа API (в том числе занятый email); остальное — общим сообщением
      const fieldErrors = {}
      for (const name of ['firstName', 'lastName', 'middleName', 'email', 'password']) {
        if (result.fields?.[name]) fieldErrors[name] = result.fields[name]
      }
      setErrors(fieldErrors)
      setFormError(Object.keys(fieldErrors).length > 0 ? '' : result.error)
      return
    }
    setCheckEmail(values.email.trim())
  }

  if (user) return <Navigate to={homePathFor(user.role)} replace />

  if (checkEmail) {
    return (
      <AuthLayout>
        <div className="auth-form auth-form--top">
          <h1 className="auth-form__title">Проверьте почту</h1>
          <p className="auth-form__hint">
            Мы отправили письмо на <strong>{checkEmail}</strong>. Перейдите по ссылке, чтобы подтвердить email и
            войти.
          </p>
          <p className="auth-form__hint">
            Не пришло? Проверьте «Спам» или запросите письмо снова на странице подтверждения.
          </p>
          <div className="auth-form__bottom">
            <Button kind="dark" full type="button" onClick={() => navigate('/login', { replace: true })}>
              К входу
            </Button>
            <div className="auth-form__switch">
              <Link to={`/verify-email`}>Отправить письмо снова</Link>
            </div>
          </div>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <h1 className="auth-form__title">Создать аккаунт</h1>

        <div className="auth-form__row">
          <Field
            label="Имя"
            name="firstName"
            autoComplete="given-name"
            value={values.firstName}
            onChange={setValue('firstName')}
            error={errors.firstName}
          />
          <Field
            label="Фамилия"
            name="lastName"
            autoComplete="family-name"
            value={values.lastName}
            onChange={setValue('lastName')}
            error={errors.lastName}
          />
        </div>

        <Field
          label="Отчество"
          name="middleName"
          autoComplete="additional-name"
          hint="Необязательно"
          value={values.middleName}
          onChange={setValue('middleName')}
          error={errors.middleName}
        />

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
          autoComplete="new-password"
          hint="Не короче 8 символов, хотя бы одна цифра"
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

        <fieldset className="auth-form__fieldset">
          <legend className="auth-form__legend">Я регистрируюсь как</legend>
          <div className="auth-form__roles">
          {ROLES.map((role) => (
            <Check
              key={role.value}
              type="radio"
              className="role-card"
              name="role"
              value={role.value}
              checked={values.role === role.value}
              onChange={setValue('role')}
            >
              <span>
                <span className="role-card__title">{role.title}</span>
                <br />
                <span className="role-card__sub">{role.description}</span>
              </span>
            </Check>
          ))}
          </div>
        </fieldset>

        {formError && (
          <p className="auth-form__error" role="alert">
            {formError}
          </p>
        )}

        <div className="auth-form__bottom">
        <Button kind="dark" full type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
        </Button>

        <div className="auth-form__switch">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </div>
        </div>
      </form>
    </AuthLayout>
  )
}
