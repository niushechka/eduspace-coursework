import Button from '../../components/Button'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { getTestDef } from '../../data/tests'
import { enrolledCourses, flatItems, itemPath, itemStatus, testInfo } from '../../utils/learning'

export default function TestsPage() {
  const { data } = useStudentData()

  const rows = enrolledCourses(data).flatMap((course) =>
    flatItems(course.slug)
      .filter((item) => item.type === 'test')
      .map((item) => {
        const def = getTestDef(course.slug, item.id)
        const info = testInfo(data, course.slug, item.id, def)
        const locked = itemStatus(data, course.slug, item) === 'locked'

        const status = locked
          ? { label: 'Закрыт', tone: 'truffle' }
          : info.passed
            ? { label: 'Зачтено', tone: 'blue' }
            : info.used > 0
              ? { label: 'Не зачтено', tone: 'truffle' }
              : { label: 'Доступен', tone: 'neutral' }

        return [
          <div key="t">
            <div className="list__title">{item.title}</div>
            <div className="list__sub">{item.moduleShort}</div>
          </div>,
          course.title,
          <Tag key="s" tone={status.tone}>
            {status.label}
          </Tag>,
          `${info.used} из ${def.maxAttempts}`,
          info.best ? `${info.best.correct} / ${info.best.total}` : '—',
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
        title="Тесты"
        sub="Время и число попыток ограничены. После завершения виден разбор каждой ошибки."
      />
      {rows.length === 0 ? (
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
