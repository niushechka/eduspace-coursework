import { useCallback, useEffect, useState } from 'react'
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
import ConfirmAction from '../../components/admin/ConfirmAction'
import Pagination from '../../components/admin/Pagination'
import { api } from '../../api/http'
import { toAdminUser } from '../../api/mappers'
import { useAdminData } from '../../context/useAdminData'
import { useAuth } from '../../context/useAuth'
import { roleMeta, roleOptions } from '../../data/admin'
import { formatDate, statusMeta, userStatus } from '../../utils/admin'
import { plural } from '../../utils/format'
import './UsersPage.css'

const PAGE_SIZE = 10

const roleFilter = [{ value: 'all', label: 'Все роли' }, ...roleOptions.map((role) => ({ value: role, label: roleMeta[role].label }))]
const statusFilter = [
  { value: 'all', label: 'Любой статус' },
  { value: 'active', label: statusMeta.active.label },
  { value: 'pending', label: statusMeta.pending.label },
  { value: 'blocked', label: statusMeta.blocked.label },
]

function StatusCell({ user }) {
  const status = userStatus(user)
  if (status === 'active') return <span className="status-ok">{statusMeta.active.label}</span>
  return <Tag tone={statusMeta[status].tone}>{statusMeta[status].label}</Tag>
}

/**
 * Панель пользователя: remount по key сбрасывает её при выборе другого пользователя.
 * API умеет менять только статус (одобрить / вернуть на проверку / заблокировать),
 * поэтому имя, email и роль показываются только для чтения.
 * TODO: редактирование имени, email и роли — когда появится PATCH /admin/users/:id.
 */
function UserEditor({ user, isSelf, busy, onStatus, onClose }) {
  const status = userStatus(user)
  const pending = status === 'pending'
  const isTeacher = user.role === 'teacher'

  return (
    <Card>
      <div className="admin-form">
        <div className="awho">
          <Avatar name={user.name} size={48} tone={Number(user.id)} />
          <div className="awho__text">
            <div className="uedit__name">{user.name}</div>
            <StatusCell user={user} />
          </div>
        </div>

        {pending && (
          <div className="notice" role="note">
            <span className="notice__title">Заявка на роль преподавателя</span>
            <span className="muted">Подана {formatDate(user.registeredAt)}</span>
            <div className="admin-form__actions">
              <Button kind="dark" size="sm" disabled={busy} onClick={() => onStatus(user, 'active', 'approved')}>
                Одобрить
              </Button>
            </div>
          </div>
        )}

        <Field label="Фамилия, имя, отчество" value={user.name} readOnly />
        <Field label="Email" type="email" autoComplete="off" value={user.email} readOnly />

        <fieldset className="admin-form__group" disabled>
          <legend className="admin-form__legend">Роль</legend>
          <div className="admin-form__radios">
            {roleOptions.map((option) => (
              <Check key={option} type="radio" name={`role-${user.id}`} checked={user.role === option} readOnly>
                {roleMeta[option].label}
              </Check>
            ))}
          </div>
        </fieldset>
        <p className="uedit__hint">
          {isSelf
            ? 'Это ваша учётная запись: менять её статус нельзя.'
            : 'Имя, email и роль пока изменить нельзя — доступно управление статусом.'}
        </p>

        {!isSelf && (
          <div className="admin-form__actions">
            {status === 'blocked' ? (
              <Button kind="dark" disabled={busy} onClick={() => onStatus(user, 'active', 'unblocked')}>
                Разблокировать
              </Button>
            ) : (
              <>
                {isTeacher && status === 'active' && (
                  <Button kind="secondary" disabled={busy} onClick={() => onStatus(user, 'pending', 'pending')}>
                    Вернуть на проверку
                  </Button>
                )}
                <ConfirmAction
                  label="Заблокировать"
                  question="Заблокировать?"
                  confirmLabel="Да, заблокировать"
                  disabled={busy}
                  onConfirm={() => onStatus(user, 'blocked', 'blocked')}
                />
              </>
            )}
            <Button kind="secondary" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        )}
        {isSelf && (
          <div className="admin-form__actions">
            <Button kind="secondary" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        )}
      </div>
    </Card>
  )
}

const STATUS_MESSAGES = {
  approved: (name) => `Заявка одобрена: ${name} получил(а) доступ преподавателя.`,
  unblocked: (name) => `Пользователь разблокирован: ${name}.`,
  blocked: (name) => `Пользователь заблокирован: ${name}.`,
  pending: (name) => `${name} возвращён(а) на проверку.`,
}

export default function UsersPage() {
  const { user: me } = useAuth()
  const { pendingTeachers, reloadPendingTeachers } = useAdminData()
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
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(null)

  const say = (text, error = false) => setFlash({ text, error })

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
      setSelected((current) => (current?.id === updated.id ? updated : current))
      say(STATUS_MESSAGES[messageKey](target.name))
      reload()
      reloadPendingTeachers()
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

      {flash && (
        <p className={flash.error ? 'admin-flash admin-flash--error' : 'admin-flash'} role={flash.error ? 'alert' : 'status'}>
          {flash.text}
        </p>
      )}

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
                    <span />
                  </div>
                  <ul className="alist" aria-label="Пользователи">
                    {users.map((item) => {
                      const isSelf = item.email === me.email
                      const blocked = item.isBlocked
                      return (
                        <li key={item.id} className="alist__item">
                          <div className={item.id === selected?.id ? 'alist__row users__cols alist__row--selected' : 'alist__row users__cols'}>
                            <div className="awho">
                              <Avatar name={item.name} size={36} tone={Number(item.id)} />
                              <div className="awho__text">
                                <div className="alist__name">{item.name}</div>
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
                            <div className="alist__actions">
                              <Button
                                kind="ghost"
                                size="sm"
                                aria-label={`Изменить: ${item.name}`}
                                onClick={() => setSelected(item)}
                              >
                                Изменить
                              </Button>
                              {isSelf ? (
                                <Tag>Это вы</Tag>
                              ) : (
                                <ConfirmAction
                                  key={blocked ? 'unblock' : 'block'}
                                  label={blocked ? 'Разблокировать' : 'Блок'}
                                  question={blocked ? 'Разблокировать?' : 'Заблокировать?'}
                                  kind={blocked ? 'secondary' : 'danger'}
                                  ariaLabel={`${blocked ? 'Разблокировать' : 'Заблокировать'}: ${item.name}`}
                                  disabled={busy}
                                  onConfirm={() => handleStatus(item, blocked ? 'active' : 'blocked', blocked ? 'unblocked' : 'blocked')}
                                />
                              )}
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
                            <Button kind="dark" size="sm" aria-label={`Одобрить: ${item.name}`} disabled={busy} onClick={() => handleStatus(item, 'active', 'approved')}>
                              Одобрить
                            </Button>
                            <ConfirmAction
                              label="Блок"
                              question="Заблокировать?"
                              ariaLabel={`Заблокировать: ${item.name}`}
                              disabled={busy}
                              onConfirm={() => handleStatus(item, 'blocked', 'blocked')}
                            />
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
              key={selected.id + selected.status}
              user={selected}
              isSelf={selected.email === me.email}
              busy={busy}
              onStatus={handleStatus}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Card className="admin-empty">Выберите пользователя в списке, чтобы изменить данные или роль.</Card>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
