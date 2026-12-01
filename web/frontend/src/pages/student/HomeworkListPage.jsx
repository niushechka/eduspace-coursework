import Button from '../../components/Button'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { flattenModules, formatDeadline, hwStatusMeta, itemPath } from '../../utils/learning'

export default function HomeworkListPage() {
  const { data, loading, error, reload } = useStudentData()

  const enrolled = (data.courses ?? []).filter(
    (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
  )

  const rows = enrolled.flatMap((entry) => {
    const detail = data.courseDetails?.[entry.course.id]
    if (!detail) return []
    return flattenModules(detail.modules)
      .filter((item) => item.type === 'homework')
      .map((item) => {
        const locked = Boolean(item.locked || item.status === 'locked')
        const status = locked
          ? { label: 'Закрыто', tone: 'truffle' }
          : hwStatusMeta[item.submissionStatus ?? 'none'] ?? hwStatusMeta.none

        return [
          <div key="t">
            <div className="list__title">{item.title}</div>
            <div className="list__sub">{item.moduleTitle}</div>
          </div>,
          entry.course.title,
          formatDeadline(item.due),
          <Tag key="s" tone={status.tone}>
            {status.label}
          </Tag>,
          item.grade !== null && item.grade !== undefined ? `${item.grade} / ${item.max}` : '—',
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
        title="Домашние задания"
        sub="Работы проверяет преподаватель курса: оценка приходит вместе с комментарием."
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
          <span role="status">Загружаем задания…</span>
        </Card>
      ) : rows.length === 0 ? (
        <Card>Домашние задания появятся после записи на курс.</Card>
      ) : (
        <Card pad={0}>
          <Table
            caption="Домашние задания по моим курсам"
            columns={['Задание', 'Курс', 'Срок сдачи', 'Статус', 'Оценка', '']}
            rows={rows}
          />
        </Card>
      )}
    </StudentLayout>
  )
}
