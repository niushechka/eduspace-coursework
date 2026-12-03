import { useEffect, useMemo, useState } from 'react'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import Select from '../../components/Select'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { flattenModules, formatDeadline, hwStatusMeta, itemExecutePath, itemPath } from '../../utils/learning'
import './listFilters.css'

const STATUS_OPTIONS = [
  { value: 'all', label: 'Все статусы' },
  { value: 'none', label: 'Не сдано' },
  { value: 'review', label: 'На проверке' },
  { value: 'rework', label: 'На доработку' },
  { value: 'accepted', label: 'Принято' },
  { value: 'locked', label: 'Закрыто' },
]

/** Чем меньше число — тем выше в списке: сначала то, что нужно сделать. */
const STATUS_ORDER = { rework: 0, none: 1, review: 2, accepted: 3, replaced: 4, locked: 5 }

function homeworkStatus(item) {
  const locked = Boolean(item.locked || item.status === 'locked')
  // Даже в закрытом модуле сохраняем факт «на доработку», если сдача уже была —
  // иначе после возврата преподавателем статус теряется за «Закрыто».
  const submissionKey = item.submissionStatus ?? 'none'
  if (locked && submissionKey !== 'rework') {
    return { key: 'locked', label: 'Закрыто', tone: 'truffle' }
  }
  const meta = hwStatusMeta[submissionKey] ?? hwStatusMeta.none
  return { key: submissionKey, ...meta }
}

function actionFor(item) {
  const locked = Boolean(item.locked || item.status === 'locked')
  if (locked) {
    return (
      <span key="a" className="list__muted">
        Откроется позже
      </span>
    )
  }
  if (item.statusMeta.key === 'rework') {
    return (
      <Button key="a" kind="secondary" size="sm" to={itemExecutePath(item.courseId, item)}>
        Доработать
      </Button>
    )
  }
  return (
    <Button key="a" kind="secondary" size="sm" to={itemPath(item.courseId, item)}>
      Открыть
    </Button>
  )
}

export default function HomeworkListPage() {
  const { data, loading, error, reload } = useStudentData()
  const [query, setQuery] = useState('')
  const [courseFilter, setCourseFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  // Подтягиваем актуальные статусы сдач: иначе после «на доработку» от преподавателя
  // кэш courseDetails ещё показывает «На проверке», и фильтр «На доработку» пустой.
  useEffect(() => {
    void reload()
  }, [reload])

  const enrolled = useMemo(
    () =>
      (data.courses ?? []).filter(
        (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
      ),
    [data.courses],
  )

  const items = useMemo(() => {
    const list = enrolled.flatMap((entry) => {
      const detail = data.courseDetails?.[entry.course.id]
      if (!detail) return []
      return flattenModules(detail.modules)
        .filter((item) => item.type === 'homework')
        .map((item) => ({
          ...item,
          courseId: entry.course.id,
          courseTitle: entry.course.title,
          statusMeta: homeworkStatus(item),
        }))
    })
    return list.sort((a, b) => {
      const byStatus = (STATUS_ORDER[a.statusMeta.key] ?? 9) - (STATUS_ORDER[b.statusMeta.key] ?? 9)
      if (byStatus !== 0) return byStatus
      const dueA = a.due ? new Date(a.due).getTime() : Number.POSITIVE_INFINITY
      const dueB = b.due ? new Date(b.due).getTime() : Number.POSITIVE_INFINITY
      return dueA - dueB
    })
  }, [enrolled, data.courseDetails])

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

  const rows = filtered.map((item) => [
    <div key="t">
      <div className="list__title">{item.title}</div>
      <div className="list__sub">{item.moduleTitle}</div>
    </div>,
    item.courseTitle,
    formatDeadline(item.due),
    <Tag key="s" tone={item.statusMeta.tone}>
      {item.statusMeta.label}
    </Tag>,
    item.grade !== null && item.grade !== undefined ? `${item.grade} / ${item.max}` : '—',
    actionFor(item),
  ])

  return (
    <StudentLayout>
      <PageHeader
        title="Домашние задания"
        sub="Работы проверяет преподаватель курса: оценка приходит вместе с комментарием."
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
          <span role="status">Загружаем задания…</span>
        </Card>
      ) : items.length === 0 ? (
        <Card>Домашние задания появятся после записи на курс.</Card>
      ) : (
        <>
          <div className="list-filters" role="search" aria-label="Фильтры домашних заданий">
            <Field
              className="list-filters__search"
              label="Поиск"
              type="search"
              placeholder="Название задания, модуль или курс"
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
                caption="Домашние задания по моим курсам"
                columns={['Задание', 'Курс', 'Срок сдачи', 'Статус', 'Оценка', '']}
                rows={rows}
              />
            </Card>
          )}
        </>
      )}
    </StudentLayout>
  )
}
