import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { validatePassword, validatePasswordConfirm, validateRequired } from '../utils/validation'
import Button from './Button'
import AvatarUploader from './AvatarUploader'
import Card from './Card'
import ConfirmDialog from './ConfirmDialog'
import Field from './Field'
import SectionTitle from './SectionTitle'
import './ProfileCards.css'

const NAME_LIMIT = 50
const ABOUT_LIMIT = 300
const LOCAL_NOTE = 'Сохраняется на этом устройстве'
const ROLE_LABELS = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' }
const NAME_FIELDS = ['lastName', 'firstName', 'middleName']
const PROFILE_FIELDS = ['lastName', 'firstName', 'middleName', 'phone', 'about']
const FIELD_LABELS = {
  lastName: 'Фамилия',
  firstName: 'Имя',
  middleName: 'Отчество',
  phone: 'Телефон',
  about: 'О себе',
}

function validateName(value, emptyMessage) {
  const empty = validateRequired(value, emptyMessage)
  if (empty) return empty
  return value.trim().length > NAME_LIMIT ? `Не больше ${NAME_LIMIT} символов` : ''
}

function validateMiddleName(value) {
  return value.trim().length > NAME_LIMIT ? `Не больше ${NAME_LIMIT} символов` : ''
}

function validatePhone(value) {
  const text = value.trim()
  if (!text) return ''
  if (!/^\+?[\d\s()-]+$/.test(text)) return 'Допустимы цифры, +, пробелы, скобки и дефис'
  const digits = text.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15) return 'Номер должен содержать от 10 до 15 цифр'
  return ''
}

const toValues = (user) => ({
  lastName: user.lastName ?? '',
  firstName: user.firstName ?? '',
  middleName: user.middleName ?? '',
  phone: user.phone ?? '',
  about: user.about ?? '',
})

const normalizeProfile = (values) => ({
  lastName: values.lastName.trim(),
  firstName: values.firstName.trim(),
  middleName: values.middleName.trim(),
  phone: values.phone.trim(),
  about: values.about.trim(),
})

function getChangedFields(current, baseline) {
  const next = normalizeProfile(current)
  const prev = normalizeProfile(baseline)
  return PROFILE_FIELDS.filter((key) => next[key] !== prev[key])
}

function InfoRow({ label, children }) {
  return (
    <div className="pcards__row">
      <dt className="pcards__label">{label}</dt>
      <dd className="pcards__value">{children}</dd>
    </div>
  )
}

/**
 * Личные данные (просмотр / редактирование) и смена пароля — общие для всех ролей.
 * Сверху — блок «Фото профиля» (загрузка и удаление фото); `caption` — подпись под именем.
 */
export default function ProfileCards({ caption }) {
  const { user, updateProfile, changePassword } = useAuth()

  const [editing, setEditing] = useState(false)
  const [baseline, setBaseline] = useState(() => toValues(user))
  const [values, setValues] = useState(() => toValues(user))
  const [errors, setErrors] = useState({})
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const [pass, setPass] = useState({ current: '', next: '', repeat: '' })
  const [passErrors, setPassErrors] = useState({})
  const [passSaved, setPassSaved] = useState(false)
  const [passSaving, setPassSaving] = useState(false)

  // Если профиль обновили извне (например админ правил себя на UsersPage) — подтянуть поля без F5.
  useEffect(() => {
    if (editing || saving) return
    const next = toValues(user)
    setBaseline(next)
    setValues(next)
  }, [
    user?.id,
    user?.lastName,
    user?.firstName,
    user?.middleName,
    user?.phone,
    user?.about,
    editing,
    saving,
  ])

  const changedFields = useMemo(() => getChangedFields(values, baseline), [values, baseline])
  const isDirty = changedFields.length > 0
  const changedLabels = changedFields.map((key) => FIELD_LABELS[key])

  const startEdit = () => {
    const next = toValues(user)
    setBaseline(next)
    setValues(next)
    setErrors({})
    setSaved(false)
    setConfirmOpen(false)
    setEditing(true)
  }

  const cancelEdit = () => {
    if (saving) return
    setValues(baseline)
    setErrors({})
    setConfirmOpen(false)
    setEditing(false)
  }

  const resetChanges = () => {
    if (saving || !isDirty) return
    setValues(baseline)
    setErrors({})
    setConfirmOpen(false)
  }

  const setValue = (name) => (event) => {
    let { value } = event.target
    // телефон: оставляем только цифры, +, пробелы, скобки и дефисы
    if (name === 'phone') value = value.replace(/[^\d+\s()-]/g, '')
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
  }

  const validateProfile = () => {
    const nextErrors = {
      lastName: validateName(values.lastName, 'Введите фамилию'),
      firstName: validateName(values.firstName, 'Введите имя'),
      middleName: validateMiddleName(values.middleName),
      phone: validatePhone(values.phone),
      about: values.about.length > ABOUT_LIMIT ? `Не больше ${ABOUT_LIMIT} символов` : '',
    }
    setErrors(nextErrors)
    return !Object.values(nextErrors).some(Boolean)
  }

  const handleSaveRequest = (event) => {
    event.preventDefault()
    if (saving || !isDirty) return
    if (!validateProfile()) return
    setConfirmOpen(true)
  }

  const closeConfirm = () => {
    if (saving) return
    setConfirmOpen(false)
  }

  const confirmSave = async () => {
    if (saving || !isDirty) return
    if (!validateProfile()) {
      setConfirmOpen(false)
      return
    }

    setSaving(true)
    const payload = normalizeProfile(values)
    const result = await updateProfile(payload)
    setSaving(false)

    if (!result.ok) {
      setConfirmOpen(false)
      const fieldErrors = {}
      NAME_FIELDS.forEach((name) => {
        if (result.fields?.[name]) fieldErrors[name] = result.fields[name]
      })
      const hasFieldErrors = Object.keys(fieldErrors).length > 0
      setErrors({ ...fieldErrors, form: hasFieldErrors ? '' : result.error })
      return
    }

    // Предпочитаем тело ответа API: AuthProvider уже setUser, шапка обновляется сразу.
    const synced = result.user
      ? {
          lastName: result.user.lastName ?? payload.lastName,
          firstName: result.user.firstName ?? payload.firstName,
          middleName: result.user.middleName ?? payload.middleName,
          phone: result.user.phone ?? payload.phone,
          about: result.user.about ?? payload.about,
        }
      : payload
    setBaseline(synced)
    setValues(synced)
    setErrors({})
    setConfirmOpen(false)
    setSaved(true)
    setEditing(false)
  }

  const setPassValue = (name) => (event) => {
    setPass((prev) => ({ ...prev, [name]: event.target.value }))
    setPassErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setPassSaved(false)
  }

  const handlePassword = async (event) => {
    event.preventDefault()
    if (passSaving) return
    const nextErrors = {
      current: pass.current ? '' : 'Введите текущий пароль',
      next: validatePassword(pass.next),
      repeat: '',
    }
    if (!nextErrors.next && pass.next === pass.current) {
      nextErrors.next = 'Новый пароль должен отличаться от текущего'
    }
    if (!nextErrors.next) nextErrors.repeat = validatePasswordConfirm(pass.next, pass.repeat)
    setPassErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) {
      setPassSaved(false)
      return
    }

    setPassSaving(true)
    const result = await changePassword(pass.current, pass.next)
    setPassSaving(false)

    if (!result.ok) {
      const wrongCurrent =
        result.code === 'INVALID_CURRENT_PASSWORD' || result.status === 401 || result.status === 403
      const current = result.fields?.currentPassword ?? (wrongCurrent ? result.error : '')
      const next = result.fields?.newPassword ?? ''
      setPassErrors({ current, next, repeat: '', form: current || next ? '' : result.error })
      setPassSaved(false)
      return
    }
    setPass({ current: '', next: '', repeat: '' })
    setPassErrors({})
    setPassSaved(true)
  }

  const fullName = [user.lastName, user.firstName, user.middleName].filter(Boolean).join(' ')
  const roleLabel = ROLE_LABELS[user.role] ?? user.role

  return (
    <>
      <Card>
        <SectionTitle>Фото профиля</SectionTitle>
        <AvatarUploader name={fullName} caption={caption ?? roleLabel} />
      </Card>

      <Card>
        <SectionTitle
          right={
            !editing && (
              <Button kind="secondary" size="sm" onClick={startEdit}>
                Редактировать
              </Button>
            )
          }
        >
          Личные данные
        </SectionTitle>

        {editing ? (
          <form className="pcards__form" onSubmit={handleSaveRequest} noValidate>
            <div className="pcards__pair">
              <Field label="Фамилия" autoComplete="family-name" maxLength={NAME_LIMIT + 10} value={values.lastName} onChange={setValue('lastName')} error={errors.lastName} />
              <Field label="Имя" autoComplete="given-name" maxLength={NAME_LIMIT + 10} value={values.firstName} onChange={setValue('firstName')} error={errors.firstName} />
            </div>
            <Field label="Отчество" autoComplete="additional-name" maxLength={NAME_LIMIT + 10} value={values.middleName} onChange={setValue('middleName')} error={errors.middleName} hint="Необязательно" />
            <div className="pcards__pair">
              <Field label="Email" type="email" autoComplete="email" value={user.email} readOnly hint="Email нельзя изменить" />
              <Field label="Роль" value={roleLabel} readOnly />
            </div>
            <Field label="Телефон" type="tel" autoComplete="tel" placeholder="+7 916 204-18-77" value={values.phone} onChange={setValue('phone')} error={errors.phone} hint={LOCAL_NOTE} />
            <Field
              multiline
              label="О себе"
              value={values.about}
              onChange={setValue('about')}
              error={errors.about}
              hint={`${values.about.length} / ${ABOUT_LIMIT} — ${LOCAL_NOTE}`}
            />
            {errors.form && (
              <p className="pcards__error" role="alert">
                {errors.form}
              </p>
            )}
            <div className="pcards__actions">
              {isDirty && (
                <>
                  <Button kind="dark" type="submit" disabled={saving}>
                    {saving ? 'Сохраняем…' : 'Сохранить'}
                  </Button>
                  <Button kind="secondary" type="button" onClick={resetChanges} disabled={saving}>
                    Сбросить изменения
                  </Button>
                </>
              )}
              <Button kind="secondary" type="button" onClick={cancelEdit} disabled={saving}>
                Отмена
              </Button>
            </div>
          </form>
        ) : (
          <>
            <dl className="pcards__list">
              <InfoRow label="ФИО">{fullName || '—'}</InfoRow>
              <InfoRow label="Email">{user.email}</InfoRow>
              <InfoRow label="Роль">{roleLabel}</InfoRow>
              <InfoRow label="Телефон">{user.phone || '—'}</InfoRow>
              <InfoRow label="О себе">
                <span className="pcards__about">{user.about || '—'}</span>
              </InfoRow>
            </dl>
            <p className="pcards__note">Телефон и «О себе» {LOCAL_NOTE.toLowerCase()}.</p>
            {saved && (
              <p className="pcards__ok" role="status">
                Изменения сохранены
              </p>
            )}
          </>
        )}
      </Card>

      <Card>
        <SectionTitle>Смена пароля</SectionTitle>
        <form className="pcards__form" onSubmit={handlePassword} noValidate>
          <Field label="Текущий пароль" type="password" autoComplete="current-password" value={pass.current} onChange={setPassValue('current')} error={passErrors.current} />
          <div className="pcards__pair">
            <Field label="Новый пароль" type="password" autoComplete="new-password" value={pass.next} onChange={setPassValue('next')} error={passErrors.next} hint="Не короче 8 символов, хотя бы одна цифра" />
            <Field label="Повторите новый пароль" type="password" autoComplete="new-password" value={pass.repeat} onChange={setPassValue('repeat')} error={passErrors.repeat} />
          </div>
          <div className="pcards__actions">
            <Button type="submit" kind="secondary" disabled={passSaving}>
              {passSaving ? 'Сохраняем…' : 'Сменить пароль'}
            </Button>
            {passErrors.form && (
              <span className="pcards__error" role="alert">
                {passErrors.form}
              </span>
            )}
            {passSaved && (
              <span className="pcards__ok" role="status">
                Пароль изменён
              </span>
            )}
          </div>
        </form>
      </Card>

      {confirmOpen && (
        <ConfirmDialog
          title="Сохранить изменения?"
          message={`Вы уверены, что хотите сохранить изменения профиля? Будут сохранены изменения: ${changedLabels.join(', ')}.`}
          cancelLabel="Отмена"
          confirmLabel="Сохранить"
          confirmKind="dark"
          busy={saving}
          busyLabel="Сохраняем…"
          onCancel={closeConfirm}
          onConfirm={confirmSave}
        />
      )}
    </>
  )
}
