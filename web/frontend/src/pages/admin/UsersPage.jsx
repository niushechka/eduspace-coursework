import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Check from '../../components/Check'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tabs from '../../components/Tabs'
import Tag from '../../components/Tag'
import ConfirmDialog from '../../components/ConfirmDialog'
import AdminFlash from '../../components/admin/AdminFlash'
import Pagination from '../../components/admin/Pagination'
import { api } from '../../api/http'
import { toAdminUser } from '../../api/mappers'
import { useAdminData } from '../../context/useAdminData'
import { useAuth } from '../../context/useAuth'
import { formatDate, roleMeta, roleOptions, statusMeta, userStatus } from '../../utils/admin'
import { plural } from '../../utils/format'
import {
  PERSON_NAME_LIMIT,
  sanitizePersonName,
  validateEmail,
  validatePersonName,
} from '../../utils/validation'
import './UsersPage.css'

const PAGE_SIZE = 10
const NAME_FIELDS = ['lastName', 'firstName', 'middleName']

const roleFilter = [{ value: 'all', label: 'Все роли' }, ...roleOptions.map((role) => ({ value: role, label: roleMeta[role].label }))]
const statusFilter = [
  { value: 'all', label: 'Любой статус' },
  { value: 'active', label: statusMeta.active.label },
  { value: 'pending', label: statusMeta.pending.label },
  { value: 'blocked', label: statusMeta.blocked.label },
]

const FIELD_LABELS = {
  lastName: 'Фамилия',
  firstName: 'Имя',
  middleName: 'Отчество',
  email: 'Email',
  role: 'Роль',
}

const toEditorValues = (user) => ({
  lastName: user.lastName ?? '',
  firstName: user.firstName ?? '',
  middleName: user.middleName ?? '',
  email: user.email ?? '',
  role: user.role,
})

const normalizeEditor = (values) => ({
  lastName: values.lastName.trim(),
  firstName: values.firstName.trim(),
  middleName: values.middleName.trim(),
  email: values.email.trim().toLowerCase(),
  role: values.role,
})

function StatusCell({ user }) {
  const status = userStatus(user)
  if (status === 'active') return <span className="status-ok">{statusMeta.active.label}</span>
  return <Tag tone={statusMeta[status].tone}>{statusMeta[status].label}</Tag>
}

/**
 * Панель пользователя: remount по key сбрасывает её при выборе другого пользователя.
 * Имя, email и роль сохраняются через PATCH /admin/users/:id; статус — отдельно.
 */
function UserEditor({ user, isSelf, busy, saving, onSave, onStatus, onApprove, onReject, onClose }) {
  const status = userStatus(user)
  const pending = status === 'pending'
  const isTeacher = user.role === 'teacher'

  const [baseline, setBaseline] = useState(() => toEditorValues(user))
  const [values, setValues] = useState(() => toEditorValues(user))
  const [errors, setErrors] = useState({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false)
  const dirtyRef = useRef(false)

  const changedFields = useMemo(() => {
    const next = normalizeEditor(values)
    const prev = normalizeEditor(baseline)
    return Object.keys(FIELD_LABELS).filter((key) => next[key] !== prev[key])
  }, [values, baseline])
  const isDirty = changedFields.length > 0
  dirtyRef.current = isDirty
  const changedLabels = changedFields.map((key) => FIELD_LABELS[key])
  const displayName = [values.lastName, values.firstName, values.middleName].filter((part) => part.trim()).join(' ') || user.name

  // После успешного PATCH selected обновляется — подтянуть шапку/поля, если форма не грязная.
  useEffect(() => {
    if (dirtyRef.current || saving) return
    const next = toEditorValues(user)
    setBaseline(next)
    setValues(next)
  }, [user, saving])

  const setValue = (name) => (event) => {
    let { value } = event.target
    if (NAME_FIELDS.includes(name)) value = sanitizePersonName(value)
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
  }

  const setRole = (role) => {
    if (isSelf || busy || saving) return
    setValues((prev) => ({ ...prev, role }))
    setErrors((prev) => ({ ...prev, role: '', form: '' }))
  }

  const validate = () => {
    const nextErrors = {
      lastName: validatePersonName(values.lastName, { emptyMessage: 'Введите фамилию', label: 'Фамилия' }),
      firstName: validatePersonName(values.firstName, { emptyMessage: 'Введите имя', label: 'Имя' }),
      middleName: validatePersonName(values.middleName, { required: false, label: 'Отчество' }),
      email: validateEmail(values.email),
      role: roleOptions.includes(values.role) ? '' : 'Выберите роль',
    }
    setErrors(nextErrors)
    return !Object.values(nextErrors).some(Boolean)
  }

  const requestSave = (event) => {
    event.preventDefault()
    if (busy || saving || !isDirty) return
    if (!validate()) return
    setConfirmOpen(true)
  }

  const closeConfirm = () => {
    if (saving) return
    setConfirmOpen(false)
  }

  const resetChanges = () => {
    if (busy || saving || !isDirty) return
    setValues(baseline)
    setErrors({})
    setConfirmOpen(false)
  }

  const confirmSave = async () => {
    if (busy || saving || !isDirty) return
    if (!validate()) {
      setConfirmOpen(false)
      return
    }

    const next = normalizeEditor(values)
    const patch = {}
    changedFields.forEach((key) => {
      patch[key] = next[key]
    })

    const result = await onSave(user, patch)
    if (!result?.ok) {
      setConfirmOpen(false)
      const fieldErrors = {}
      ;['lastName', 'firstName', 'middleName', 'email', 'role'].forEach((name) => {
        if (result?.fields?.[name]) fieldErrors[name] = result.fields[name]
      })
      setErrors({
        ...fieldErrors,
        form: Object.keys(fieldErrors).length > 0 ? '' : result?.error || 'Не удалось сохранить',
      })
      return
    }

    setBaseline(next)
    setValues(next)
    setErrors({})
    setConfirmOpen(false)
  }

  const locked = busy || saving

  return (
    <Card>
      <form className="admin-form" onSubmit={requestSave} noValidate>
        <div className="awho">
          <Avatar name={displayName} size={48} tone={Number(user.id)} />
          <div className="awho__text">
            <div className="uedit__name">{displayName}</div>
            <StatusCell user={user} />
          </div>
        </div>

        {pending && (
          <div className="uedit__notice" role="note">
            <span className="uedit__notice-title">Заявка на роль преподавателя</span>
            <span className="uedit__notice-meta">Подана {formatDate(user.registeredAt)}</span>
            <div className="admin-form__actions">
              <Button kind="dark" size="sm" type="button" disabled={locked} onClick={() => onApprove(user)}>
                Одобрить
              </Button>
              {!isSelf && (
                <Button kind="danger" size="sm" type="button" disabled={locked} onClick={() => onReject(user)}>
                  Отклонить
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="uedit__pair">
          <Field
            label="Фамилия"
            autoComplete="family-name"
            maxLength={PERSON_NAME_LIMIT + 10}
            value={values.lastName}
            onChange={setValue('lastName')}
            error={errors.lastName}
            disabled={locked}
          />
          <Field
            label="Имя"
            autoComplete="given-name"
            maxLength={PERSON_NAME_LIMIT + 10}
            value={values.firstName}
            onChange={setValue('firstName')}
            error={errors.firstName}
            disabled={locked}
          />
        </div>
        <Field
          label="Отчество"
          autoComplete="additional-name"
          maxLength={PERSON_NAME_LIMIT + 10}
          value={values.middleName}
          onChange={setValue('middleName')}
          error={errors.middleName}
          hint="Необязательно"
          disabled={locked}
        />
        <Field
          label="Email"
          type="email"
          autoComplete="off"
          value={values.email}
          onChange={setValue('email')}
          error={errors.email}
          disabled={locked}
        />

        <fieldset className="admin-form__group" disabled={isSelf || locked}>
          <legend className="admin-form__legend">Роль</legend>
          <div className="admin-form__radios">
            {roleOptions.map((option) => (
              <Check
                key={option}
                type="radio"
                name={`role-${user.id}`}
                checked={values.role === option}
                onChange={() => setRole(option)}
              >
                {roleMeta[option].label}
              </Check>
            ))}
          </div>
        </fieldset>
        {errors.role && (
          <p className="uedit__error" role="alert">
            {errors.role}
          </p>
        )}
        <p className="uedit__hint">
          {isSelf
            ? 'Это ваша учётная запись: роль и статус менять нельзя, имя и email — можно.'
            : 'Изменения имени, email и роли сохраняются после подтверждения.'}
        </p>
        {errors.form && (
          <p className="uedit__error" role="alert">
            {errors.form}
          </p>
        )}

        <div className="admin-form__actions">
          {isDirty && (
            <>
              <Button kind="dark" type="submit" disabled={locked}>
                {saving ? 'Сохраняем…' : 'Сохранить'}
              </Button>
              <Button kind="secondary" type="button" onClick={resetChanges} disabled={locked}>
                Сбросить изменения
              </Button>
            </>
          )}
          {!isSelf &&
            (status === 'blocked' ? (
              <Button kind="dark" type="button" disabled={locked} onClick={() => onStatus(user, 'active', 'unblocked')}>
                Разблокировать
              </Button>
            ) : (
              <>
                {isTeacher && status === 'active' && (
                  <Button kind="secondary" type="button" disabled={locked} onClick={() => onStatus(user, 'pending', 'pending')}>
                    Вернуть на проверку
                  </Button>
                )}
                <Button
                  kind="danger"
                  type="button"
                  disabled={locked}
                  onClick={() => setBlockConfirmOpen(true)}
                >
                  Заблокировать
                </Button>
              </>
            ))}
          <Button kind="secondary" type="button" onClick={onClose} disabled={saving}>
            Закрыть
          </Button>
        </div>
      </form>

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

      {blockConfirmOpen && (
        <ConfirmDialog
          title="Заблокировать пользователя?"
          message={`Заблокировать «${displayName}»? Доступ к платформе будет закрыт.`}
          cancelLabel="Отмена"
          confirmLabel="Заблокировать"
          confirmKind="danger"
          busy={busy}
          busyLabel="Блокируем…"
          onCancel={() => {
            if (!busy) setBlockConfirmOpen(false)
          }}
          onConfirm={() => {
            setBlockConfirmOpen(false)
            onStatus(user, 'blocked', 'blocked')
          }}
        />
      )}
    </Card>
  )
}

const STATUS_MESSAGES = {
  approved: (name) => `Заявка одобрена: ${name} получил(а) доступ преподавателя.`,
  rejected: (name) => `Заявка отклонена: ${name}.`,
  unblocked: (name) => `Пользователь разблокирован: ${name}.`,
  blocked: (name) => `Пользователь заблокирован: ${name}.`,
  pending: (name) => `${name} возвращён(а) на проверку.`,
}

export default function UsersPage() {
  const { user: me, refreshProfile } = useAuth()
  const { pendingTeachers, reloadPendingTeachers, updateUser, removeUser } = useAdminData()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''

  const [tab, setTab] = useState('all')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [debouncedQuery, setDebouncedQuery] = useState(query.trim())
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: '', items: [], total: 0, error: '' })
  const [selected, setSelected] = useState(null)
  const [approveTarget, setApproveTarget] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState(null)

  const say = (text, error = false) => setFlash({ text, error })

  /** Сразу обновляет строку списка и выбранного пользователя из ответа API. */
  const applyUserLocally = useCallback((updated) => {
    setSelected((current) => (current?.id === updated.id ? updated : current))
    setResult((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
    }))
    updateUser(updated)
  }, [updateUser])

  const setQuery = (value) => {
    setSearchParams(value ? { q: value } : {}, { replace: true })
  }

  // поиск уходит на сервер с небольшой задержкой, чтобы не слать запрос на каждую букву
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const requestsTab = tab === 'requests'
  const params = new URLSearchParams()
  if (requestsTab) {
    params.set('role', 'teacher')
    params.set('status', 'pending')
    params.set('limit', '50')
  } else {
    if (role !== 'all') params.set('role', role)
    if (status !== 'all') params.set('status', status)
    params.set('page', String(page))
    params.set('limit', String(PAGE_SIZE))
  }
  if (debouncedQuery) params.set('q', debouncedQuery)
  const requestKey = `${params.toString()}#${reloadKey}`
  const loading = result.key !== requestKey

  useEffect(() => {
    let active = true
    api
      .get(`/api/admin/users?${requestKey.split('#')[0]}`)
      .then((data) => {
        if (active) setResult({ key: requestKey, items: data.items.map(toAdminUser), total: data.total, error: '' })
      })
      .catch((error) => {
        if (active) setResult({ key: requestKey, items: [], total: 0, error: error.message })
      })
    return () => {
      active = false
    }
  }, [requestKey])

  const reload = useCallback(() => setReloadKey((value) => value + 1), [])

  const users = result.items
  const total = result.total

  const changeFilter = (setter) => (event) => {
    setter(event.target.value)
    setPage(1)
  }

  /** Сохранение имени / email / роли через PATCH /api/admin/users/:id. */
  const handleSaveProfile = async (target, patch) => {
    setSaving(true)
    try {
      const data = await api.patch(`/api/admin/users/${target.id}`, patch)
      const updated = toAdminUser(data.user)
      applyUserLocally(updated)
      // Свою учётку — сразу в AuthProvider (шапка / профиль), чужую — только админ-UI.
      if (Number(updated.id) === Number(me.id)) await refreshProfile()
      say(`Профиль обновлён: ${updated.name}.`)
      if (patch.role !== undefined) void reloadPendingTeachers()
      return { ok: true, user: updated }
    } catch (error) {
      say(error.message, true)
      return { ok: false, error: error.message, fields: error.fields, code: error.code }
    } finally {
      setSaving(false)
    }
  }

  /** Смена статуса через PATCH /api/admin/users/:id/status. */
  const handleStatus = async (target, nextStatus, messageKey) => {
    if (target.email === me.email) {
      say('Нельзя изменить статус собственной учётной записи.', true)
      return
    }
    setBusy(true)
    try {
      const data = await api.patch(`/api/admin/users/${target.id}/status`, { status: nextStatus })
      const updated = toAdminUser(data.user)
      applyUserLocally(updated)
      say(STATUS_MESSAGES[messageKey](target.name))
      // Заявки / фильтры статуса — точечный refetch списка и счётчика.
      reload()
      void reloadPendingTeachers()
    } catch (error) {
      say(error.message, true)
    } finally {
      setBusy(false)
    }
  }

  const requestApprove = (target) => {
    if (target.email === me.email) {
      say('Нельзя изменить статус собственной учётной записи.', true)
      return
    }
    setApproveTarget(target)
  }

  const confirmApprove = async () => {
    if (!approveTarget || busy) return
    const target = approveTarget
    setBusy(true)
    try {
      const data = await api.patch(`/api/admin/users/${target.id}/status`, { status: 'active' })
      const updated = toAdminUser(data.user)
      applyUserLocally(updated)
      // На вкладке заявок одобренный сразу исчезает из текущего списка.
      if (tab === 'requests') {
        setResult((prev) => ({
          ...prev,
          items: prev.items.filter((item) => item.id !== updated.id),
          total: Math.max(0, prev.total - 1),
        }))
        setSelected((current) => (current?.id === updated.id ? null : current))
      }
      say(STATUS_MESSAGES.approved(target.name))
      setApproveTarget(null)
      void reloadPendingTeachers()
    } catch (error) {
      say(error.message, true)
    } finally {
      setBusy(false)
    }
  }

  const requestReject = (target) => {
    if (target.email === me.email) {
      say('Нельзя отклонить собственную заявку.', true)
      return
    }
    setRejectTarget(target)
  }

  /** Отклонение заявки: письмо + удаление pending-аккаунта (не блокировка). */
  const confirmReject = async () => {
    if (!rejectTarget || busy) return
    const target = rejectTarget
    setBusy(true)
    try {
      await api.post(`/api/admin/users/${target.id}/reject-teacher`)
      setSelected((current) => (current?.id === target.id ? null : current))
      setResult((prev) => ({
        ...prev,
        items: prev.items.filter((item) => item.id !== target.id),
        total: Math.max(0, prev.total - 1),
      }))
      removeUser(target.id)
      say(STATUS_MESSAGES.rejected(target.name))
      setRejectTarget(null)
      void reloadPendingTeachers()
    } catch (error) {
      say(error.message, true)
    } finally {
      setBusy(false)
    }
  }

  const subtitle = `${pendingTeachers} ${plural(pendingTeachers, 'заявка', 'заявки', 'заявок')} на роль преподавателя`
  const requests = requestsTab ? users : []

  return (
    <AdminLayout>
      <PageHeader title="Пользователи" sub={subtitle} />

      <div className="admin-toolbar">
        <Field
          label="Поиск"
          type="search"
          placeholder="Имя или email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {tab === 'all' && (
          <>
            <Select label="Роль" value={role} options={roleFilter} onChange={changeFilter(setRole)} />
            <Select label="Статус" value={status} options={statusFilter} onChange={changeFilter(setStatus)} />
          </>
        )}
      </div>

      <Tabs
        label="Списки пользователей"
        active={tab}
        onChange={(key) => {
          setTab(key)
          setPage(1)
          setFlash(null)
        }}
        items={[
          { key: 'all', label: 'Все пользователи' },
          { key: 'requests', label: `Заявки преподавателей (${pendingTeachers})` },
        ]}
      />
      <div className="users__gap" />

      <AdminFlash flash={flash} />

      <div className="admin-grid">
        <div>
          {tab === 'all' ? (
            <>
              <SectionTitle right={<Eyebrow>{total} найдено</Eyebrow>}>Список</SectionTitle>
              {result.error ? (
                <Card className="admin-empty" role="alert">
                  Не удалось загрузить пользователей: {result.error}{' '}
                  <Button kind="secondary" size="sm" onClick={reload}>
                    Повторить
                  </Button>
                </Card>
              ) : loading && users.length === 0 ? (
                <Card className="admin-empty" role="status">
                  Загружаем пользователей…
                </Card>
              ) : users.length === 0 ? (
                <Card className="admin-empty">Никого не нашлось — измените поиск или фильтры.</Card>
              ) : (
                <Card pad={0}>
                  <div className="alist__head users__cols" aria-hidden="true">
                    <span>Пользователь</span>
                    <span>Роль</span>
                    <span>Статус</span>
                    <span>Регистрация</span>
                  </div>
                  <ul className="alist" aria-label="Пользователи">
                    {users.map((item) => {
                      const isSelf = item.id === me.id
                      const isSelected = item.id === selected?.id
                      return (
                        <li key={item.id} className="alist__item">
                          <div className={isSelected ? 'alist__row users__cols alist__row--selected' : 'alist__row users__cols'}>
                            <div className="awho">
                              <Avatar name={item.name} size={36} tone={Number(item.id)} />
                              <div className="awho__text">
                                <div className="users__who-name">
                                  <button
                                    type="button"
                                    className="users__name-btn"
                                    aria-label={`Изменить профиль: ${item.name}`}
                                    aria-pressed={isSelected}
                                    onClick={() => setSelected(item)}
                                  >
                                    {item.name}
                                  </button>
                                  {isSelf && <Tag>Это вы</Tag>}
                                </div>
                                <div className="alist__sub">{item.email}</div>
                              </div>
                            </div>
                            <div className="alist__cell">
                              <Tag tone={roleMeta[item.role].tone}>{roleMeta[item.role].label}</Tag>
                            </div>
                            <div className="alist__cell">
                              <StatusCell user={item} />
                            </div>
                            <div className="alist__cell">
                              <span className="alist__label">Регистрация: </span>
                              {formatDate(item.registeredAt)}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} label="Страницы списка пользователей" />
                </Card>
              )}
            </>
          ) : (
            <>
              <SectionTitle right={<Eyebrow>{pendingTeachers} ждут решения</Eyebrow>}>Заявки преподавателей</SectionTitle>
              {result.error ? (
                <Card className="admin-empty" role="alert">
                  Не удалось загрузить заявки: {result.error}{' '}
                  <Button kind="secondary" size="sm" onClick={reload}>
                    Повторить
                  </Button>
                </Card>
              ) : loading && requests.length === 0 ? (
                <Card className="admin-empty" role="status">
                  Загружаем заявки…
                </Card>
              ) : requests.length === 0 ? (
                <Card className="admin-empty">Новых заявок на роль преподавателя нет.</Card>
              ) : (
                <Card pad={0}>
                  <ul className="alist" aria-label="Заявки преподавателей">
                    {requests.map((item) => (
                      <li key={item.id} className="alist__item">
                        <div className="alist__row users__req">
                          <div className="awho">
                            <Avatar name={item.name} size={36} tone={Number(item.id)} />
                            <div className="awho__text">
                              <div className="alist__name">{item.name}</div>
                              <div className="alist__sub">{item.email}</div>
                            </div>
                          </div>
                          {/* TODO: текст заявки появится, когда бэкенд начнёт его хранить */}
                          <div className="alist__cell alist__wide users__about muted">Ожидает проверки администратором</div>
                          <div className="alist__cell">
                            <span className="alist__label">Подана: </span>
                            {formatDate(item.registeredAt)}
                          </div>
                          <div className="alist__actions">
                            <Button
                              kind="dark"
                              size="sm"
                              aria-label={`Одобрить: ${item.name}`}
                              disabled={busy}
                              onClick={() => requestApprove(item)}
                            >
                              Одобрить
                            </Button>
                            <Button
                              kind="danger"
                              size="sm"
                              aria-label={`Отклонить заявку: ${item.name}`}
                              disabled={busy}
                              onClick={() => requestReject(item)}
                            >
                              Отклонить
                            </Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>

        <div className="admin-side">
          <SectionTitle>Редактирование</SectionTitle>
          {selected ? (
            <UserEditor
              key={selected.id}
              user={selected}
              isSelf={Number(selected.id) === Number(me.id)}
              busy={busy}
              saving={saving}
              onSave={handleSaveProfile}
              onStatus={handleStatus}
              onApprove={requestApprove}
              onReject={requestReject}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Card className="admin-empty">Нажмите на ФИО пользователя в списке, чтобы изменить имя, email или роль.</Card>
          )}
        </div>
      </div>

      {approveTarget && (
        <ConfirmDialog
          title="Одобрить заявку?"
          message="Одобрить заявку на роль преподавателя?"
          cancelLabel="Отмена"
          confirmLabel="Одобрить"
          confirmKind="dark"
          busy={busy}
          busyLabel="Одобряем…"
          onCancel={() => {
            if (!busy) setApproveTarget(null)
          }}
          onConfirm={confirmApprove}
        />
      )}

      {rejectTarget && (
        <ConfirmDialog
          title="Отклонить заявку?"
          message="Отклонить заявку на роль преподавателя? Учётная запись будет удалена."
          cancelLabel="Отмена"
          confirmLabel="Отклонить"
          confirmKind="danger"
          busy={busy}
          busyLabel="Отклоняем…"
          onCancel={() => {
            if (!busy) setRejectTarget(null)
          }}
          onConfirm={confirmReject}
        />
      )}
    </AdminLayout>
  )
}
