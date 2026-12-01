import Button from '../../components/Button'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { flattenModules, itemPath } from '../../utils/learning'

export default function TestsPage() {
  const { data, loading, error, reload } = useStudentData()

  const enrolled = (data.courses ?? []).filter(
    (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
  )

  const rows = enrolled.flatMap((entry) => {
    const detail = data.courseDetails?.[entry.course.id]
    if (!detail) return []
    return flattenModules(detail.modules)
      .filter((item) => item.type === 'test')
      .map((item) => {
        const locked = Boolean(item.locked || item.status === 'locked')
        const used = item.attemptsUsed ?? 0
        const maxAttempts = item.maxAttempts ?? 3
        const passed = Boolean(item.passed)
        const bestScore = item.bestScore

        const status = locked
          ? { label: 'Закрыт', tone: 'truffle' }
          : passed
            ? { label: 'Зачтено', tone: 'blue' }
            : used > 0
              ? { label: 'Не зачтено', tone: 'truffle' }
              : { label: 'Доступен', tone: 'neutral' }

        return [
          <div key="t">
            <div className="list__title">{item.title}</div>
            <div className="list__sub">{item.moduleTitle}</div>
          </div>,
          entry.course.title,
          <Tag key="s" tone={status.tone}>
            {status.label}
          </Tag>,
          `${used} из ${maxAttempts}`,
          bestScore !== null && bestScore !== undefined ? `${bestScore}%` : '—',
          locked ? (
            <span key="a" className="list__muted">
              Откроется позже
            </span>
          ) : (
            <Button key="a" kind="secondary" size="sm" to={itemPath(entry.course.id, item)}>
              Открыть
            </Button>
          ),
        ]
      })
  })

  return (
    <StudentLayout>
      <PageHeader
        title="Тесты"
        sub="Время и число попыток ограничены. После зачтённой попытки виден разбор ошибок."
      />
      {error && rows.length === 0 ? (
        <Card>
          <p>{error}</p>
          <Button kind="secondary" size="sm" onClick={reload}>
            Повторить
          </Button>
        </Card>
      ) : loading && rows.length === 0 ? (
        <Card>
          <span role="status">Загружаем тесты…</span>
        </Card>
      ) : rows.length === 0 ? (
        <Card>Тесты появятся после записи на курс.</Card>
      ) : (
        <Card pad={0}>
          <Table
            caption="Тесты по моим курсам"
            columns={['Тест', 'Курс', 'Статус', 'Попытки', 'Лучший результат', '']}
            rows={rows}
          />
        </Card>
      )}
    </StudentLayout>
  )
}
