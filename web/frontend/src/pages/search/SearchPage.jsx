import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import Button from '../../components/Button'
import Card from '../../components/Card'
import HighlightedText from '../../components/HighlightedText'
import Chevron from '../../components/icons/Chevron'
import PageHeader from '../../components/PageHeader'
import Pagination from '../../components/Pagination'
import StudentLayout from '../../components/StudentLayout'
import Tabs from '../../components/Tabs'
import TeacherLayout from '../../components/TeacherLayout'
import { useAuth } from '../../context/useAuth'
import { useCabinetSearchIndex } from '../../hooks/useCabinetSearchIndex'
import { groupResults, quickQueries, SEARCH_PATH, searchAll } from '../../utils/cabinetSearch'
import './SearchPage.css'

const NO_INDEX = []
const PAGINATE_FROM = 30
const PAGE_SIZE = 10

const typeLabels = {
  sections: 'Раздел',
  courses: 'Курс',
  categories: 'Категория',
  items: 'Материал',
  people: 'Человек',
  actions: 'Действие',
}

const searchUrl = (q) => `${SEARCH_PATH}?q=${encodeURIComponent(q)}`

function QuickQueries({ role }) {
  return (
    <ul className="search-page__quick" aria-label="Быстрые запросы">
      {quickQueries(role).map((text) => (
        <li key={text}>
          <Link to={searchUrl(text)} className="search-page__chip">
            {text}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function ResultRow({ item, query, onAction }) {
  const body = (
    <>
      <span className="search-result__type">{typeLabels[item.group]}</span>
      <span className="search-result__main">
        <span className="search-result__title">
          <HighlightedText text={item.title} query={query} />
        </span>
        {item.hint && <span className="search-result__hint">{item.hint}</span>}
        {item.meta?.length > 0 && <span className="search-result__meta">{item.meta.join(' — ')}</span>}
      </span>
    </>
  )

  return (
    <li className="search-result">
      {item.action ? (
        <div className="search-result__row">
          {body}
          <Button kind="secondary" size="sm" onClick={() => onAction(item.action)}>
            {item.title}
          </Button>
        </div>
      ) : (
        <Link to={item.to} className="search-result__row search-result__link">
          {body}
          <span className="search-result__go" aria-hidden="true">
            <Chevron direction="right" />
          </span>
        </Link>
      )}
    </li>
  )
}

function SearchContent() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const index = useCabinetSearchIndex() ?? NO_INDEX
  const [params, setParams] = useSearchParams()

  const q = (params.get('q') ?? '').trim()
  const typeParam = params.get('type') ?? 'all'
  const pageParam = Number.parseInt(params.get('page') ?? '1', 10)

  const [draft, setDraft] = useState(q)
  const [syncedQ, setSyncedQ] = useState(q)
  if (syncedQ !== q) {
    setSyncedQ(q)
    setDraft(q)
  }

  const found = useMemo(() => searchAll(index, q), [index, q])
  // без запроса показываем основные разделы роли
  const sections = useMemo(
    () => groupResults(index.filter((item) => item.group === 'sections')),
    [index],
  )

  const view = q ? found : sections
  const tabs = [
    { key: 'all', label: `Все — ${view.total}` },
    ...view.groups.map((group) => ({ key: group.id, label: `${group.label} — ${group.options.length}` })),
  ]
  const type = tabs.some((tab) => tab.key === typeParam) ? typeParam : 'all'
  const options = view.groups
    .filter((group) => type === 'all' || group.id === type)
    .flatMap((group) => group.options)

  const paginated = options.length > PAGINATE_FROM
  const pages = paginated ? Math.ceil(options.length / PAGE_SIZE) : 1
  const page = Math.min(Math.max(Number.isNaN(pageParam) ? 1 : pageParam, 1), pages)
  const shown = paginated ? options.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : options

  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value == null || value === '' || value === 'all' || (key === 'page' && value === 1)) next.delete(key)
      else next.set(key, String(value))
    }
    setParams(next, { replace: true })
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const text = draft.trim()
    navigate(text ? searchUrl(text) : SEARCH_PATH, { replace: true })
  }

  const handleAction = async (name) => {
    if (name !== 'logout') return
    await logout()
    navigate('/', { replace: true })
  }

  const sub = q
    ? `По запросу «${q}» найдено ${found.total}`
    : 'Введите запрос: раздел, курс, урок или сертификат'

  return (
    <>
      <PageHeader title="Результаты поиска" sub={sub} />

      <div className="search-page">
        <form className="search-page__form" role="search" onSubmit={handleSubmit}>
          <input
            type="search"
            className="search-page__input"
            placeholder="Поиск по кабинету"
            aria-label="Поиск по кабинету"
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit">Найти</Button>
        </form>

        {q && found.total === 0 ? (
          <Card className="search-page__empty">
            <h2 className="search-page__empty-title">Ничего не найдено по запросу «{q}»</h2>
            <p className="search-page__empty-text">
              Попробуйте другое слово или поищите по разделам, курсам, урокам и сертификатам.
            </p>
            <QuickQueries role={user.role} />
          </Card>
        ) : (
          <>
            {!q && (
              <div className="search-page__intro">
                <h2 className="search-page__subtitle">Популярные запросы</h2>
                <QuickQueries role={user.role} />
                <h2 className="search-page__subtitle">Основные разделы</h2>
              </div>
            )}

            {q && tabs.length > 2 && <Tabs items={tabs} active={type} onChange={(key) => update({ type: key, page: 1 })} label="Типы результатов" />}

            <ul className="search-page__list">
              {shown.map(({ item }) => (
                <ResultRow key={item.id} item={item} query={q} onAction={handleAction} />
              ))}
            </ul>

            <Pagination
              page={page}
              pages={pages}
              onChange={(next) => update({ page: next })}
              label="Страницы результатов поиска"
            />
          </>
        )}
      </div>
    </>
  )
}

/** /search — результаты поиска по кабинету в каркасе роли пользователя (как /profile). */
export default function SearchPage() {
  const { user } = useAuth()
  const Layout = user.role === 'teacher' ? TeacherLayout : user.role === 'admin' ? AdminLayout : StudentLayout
  return (
    <Layout>
      <SearchContent />
    </Layout>
  )
}
