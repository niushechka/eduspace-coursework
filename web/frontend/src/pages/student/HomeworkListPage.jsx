import Button from '../../components/Button'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { getHomeworkDef } from '../../data/homework'
import {
  enrolledCourses,
  flatItems,
  hwStatus,
  hwStatusMeta,
  isModuleUnlocked,
  itemKey,
  itemPath,
} from '../../utils/learning'

export default function HomeworkListPage() {
  const { data } = useStudentData()

  const rows = enrolledCourses(data).flatMap((course) =>
    flatItems(course.slug)
      .filter((item) => item.type === 'homework')
      .map((item) => {
        const def = getHomeworkDef(course.slug, item.id)
        const locked = !isModuleUnlocked(data, course.slug, item.moduleIndex)
        const status = locked
          ? { label: 'Закрыто', tone: 'truffle' }
          : hwStatusMeta[hwStatus(data, course.slug, item.id)]
        const history = data.submissions[itemKey(course.slug, item.id)] ?? []
        const last = history[history.length - 1]

        return [
          <div key="t">
            <div className="list__title">{item.title}</div>
            <div className="list__sub">{item.moduleShort}</div>
          </div>,
          course.title,
          def.due,
          <Tag key="s" tone={status.tone}>
            {status.label}
          </Tag>,
          last && last.grade !== null ? `${last.grade} / ${def.max}` : '—',
          locked ? (
            <span key="a" className="list__muted">
              Откроется позже
            </span>
          ) : (
            <Button key="a" kind="secondary" size="sm" to={itemPath(course.slug, item)}>
              Открыть
            </Button>
          ),
        ]
      }),
  )

  return (
    <StudentLayout>
      <PageHeader
        title="Домашние задания"
        sub="Работы проверяет преподаватель курса: оценка приходит вместе с комментарием."
      />
      {rows.length === 0 ? (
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
