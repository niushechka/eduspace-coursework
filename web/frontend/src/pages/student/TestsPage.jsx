import { useMemo, useState } from 'react'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import Select from '../../components/Select'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { flattenModules, itemPath } from '../../utils/learning'
import './listFilters.css'

const STATUS_OPTIONS = [
  { value: 'all', label: 'Все статусы' },
  { value: 'available', label: 'Доступен' },
  { value: 'passed', label: 'Зачтено' },
  { value: 'failed', label: 'Не зачтено' },
  { value: 'locked', label: 'Закрыт' },
]

function testStatus(item) {
  const locked = Boolean(item.locked || item.status === 'locked')
  const used = item.attemptsUsed ?? 0
  const passed = Boolean(item.passed)
  if (locked) return { key: 'locked', label: 'Закрыт', tone: 'truffle' }
  if (passed) return { key: 'passed', label: 'Зачтено', tone: 'blue' }
  if (used > 0) return { key: 'failed', label: 'Не зачтено', tone: 'truffle' }
  return { key: 'available', label: 'Доступен', tone: 'neutral' }
}

export default function TestsPage() {
  const { data, loading, error, reload } = useStudentData()
  const [query, setQuery] = useState('')
  const [courseFilter, setCourseFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const enrolled = useMemo(
    () =>
      (data.courses ?? []).filter(
        (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
      ),
    [data.courses],
  )

  const items = useMemo(
    () =>
      enrolled.flatMap((entry) => {
        const detail = data.courseDetails?.[entry.course.id]
        if (!detail) return []
        return flattenModules(detail.modules)
          .filter((item) => item.type === 'test')
          .map((item) => ({
            ...item,
            courseId: entry.course.id,
            courseTitle: entry.course.title,
            statusMeta: testStatus(item),
          }))
      }),
    [enrolled, data.courseDetails],
  )

  const courseOptions = useMemo(
    () => [
      { value: 'all', label: 'Все курсы' },
      ...enrolled
        .filter((entry) => items.some((item) => item.courseId === entry.course.id))
        .map((entry) => ({ value: String(entry.course.id), label: entry.course.title })),
    ],
    [enrolled, items],
  )

  const needle = query.trim().toLowerCase()
  const filtersActive = Boolean(needle) || courseFilter !== 'all' || statusFilter !== 'all'

  const filtered = items.filter((item) => {
    if (courseFilter !== 'all' && String(item.courseId) !== String(courseFilter)) return false
    if (statusFilter !== 'all' && item.statusMeta.key !== statusFilter) return false
    if (!needle) return true
    return [item.title, item.moduleTitle, item.courseTitle]
      .filter(Boolean)
      .some((text) => text.toLowerCase().includes(needle))
  })

  const resetFilters = () => {
    setQuery('')
    setCourseFilter('all')
    setStatusFilter('all')
  }

  const rows = filtered.map((item) => {
    const used = item.attemptsUsed ?? 0
    const maxAttempts = item.maxAttempts ?? 3
    const bestScore = item.bestScore
    const locked = item.statusMeta.key === 'locked'

    return [
      <div key="t">
        <div className="list__title">{item.title}</div>
        <div className="list__sub">{item.moduleTitle}</div>
      </div>,
      item.courseTitle,
      <Tag key="s" tone={item.statusMeta.tone}>
        {item.statusMeta.label}
      </Tag>,
      `${used} из ${maxAttempts}`,
      bestScore !== null && bestScore !== undefined ? `${bestScore}%` : '—',
      locked ? (
        <span key="a" className="list__muted">
          Откроется позже
        </span>
      ) : (
        <Button key="a" kind="secondary" size="sm" to={itemPath(item.courseId, item)}>
          Открыть
        </Button>
      ),
    ]
  })

  return (
    <StudentLayout>
      <PageHeader
        title="Тесты"
        sub="Время и число попыток ограничены. После зачтённой попытки виден разбор ошибок."
      />
      {error && items.length === 0 ? (
        <Card>
          <p>{error}</p>
          <Button kind="secondary" size="sm" onClick={reload}>
            Повторить
          </Button>
        </Card>
      ) : loading && items.length === 0 ? (
        <Card>
          <span role="status">Загружаем тесты…</span>
        </Card>
      ) : items.length === 0 ? (
        <Card>Тесты появятся после записи на курс.</Card>
      ) : (
        <>
          <div className="list-filters" role="search" aria-label="Фильтры тестов">
            <Field
              className="list-filters__search"
              label="Поиск"
              type="search"
              placeholder="Название теста, модуль или курс"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Select
              className="list-filters__select"
              label="Курс"
              value={courseFilter}
              options={courseOptions}
              onChange={(event) => setCourseFilter(event.target.value)}
            />
            <Select
              className="list-filters__select"
              label="Статус"
              value={statusFilter}
              options={STATUS_OPTIONS}
              onChange={(event) => setStatusFilter(event.target.value)}
            />
          </div>

          <div className="list-filters__meta">
            <div className="list-filters__count" aria-live="polite">
              {filtered.length === items.length
                ? `Всего: ${items.length}`
                : `Найдено: ${filtered.length} из ${items.length}`}
            </div>
            {filtersActive && (
              <button type="button" className="list-filters__reset" onClick={resetFilters}>
                Сбросить фильтры
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <Card>Ничего не найдено. Измените поиск или сбросьте фильтры.</Card>
          ) : (
            <Card pad={0}>
              <Table
                caption="Тесты по моим курсам"
                columns={['Тест', 'Курс', 'Статус', 'Попытки', 'Лучший результат', '']}
                rows={rows}
              />
            </Card>
          )}
        </>
      )}
    </StudentLayout>
  )
}
