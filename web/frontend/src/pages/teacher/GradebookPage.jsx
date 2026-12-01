import { useState } from 'react'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { people } from '../../data/teacherData'
import { plural } from '../../utils/format'
import { EXCELLENT_AVG, LAGGING_AVG, averageScore, avgStatus, formatScore, gradableItems, gradedCount, itemMax, scoreRatio, shortName } from '../../utils/teacher'
import './GradebookPage.css'

const BUCKETS = ['0–3', '4–5', '6–7', '8–9', '10']
const bucketOf = (value) => (value <= 3 ? 0 : value <= 5 ? 1 : value <= 7 ? 2 : value <= 9 ? 3 : 4)

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)

function cellTone(ratio) {
  if (ratio === null) return 'none'
  if (ratio >= 0.8) return 'good'
  if (ratio >= 0.6) return 'mid'
  return 'low'
}

/** Кольцевая диаграмма «сдано / не сдано» на SVG без библиотек. */
function Donut({ passed, total }) {
  const radius = 42
  const length = 2 * Math.PI * radius
  const share = total ? passed / total : 0
  return (
    <svg className="donut" viewBox="0 0 110 110" role="img" aria-label={`Тесты сданы: ${passed} из ${total}`}>
      <circle cx="55" cy="55" r={radius} className="donut__track" />
      <circle
        cx="55"
        cy="55"
        r={radius}
        className="donut__value"
        strokeDasharray={`${length * share} ${length}`}
        transform="rotate(-90 55 55)"
      />
      <text x="55" y="61" textAnchor="middle" className="donut__text">
        {total ? `${Math.round(share * 100)}%` : '—'}
      </text>
    </svg>
  )
}

function downloadCsv(filename, rows) {
  const text = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';')).join('\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function GradebookPage() {
  const { data } = useTeacherData()
  const [courseId, setCourseId] = useState(data.courses[0]?.id ?? '')

  const course = data.courses.find((item) => item.id === courseId)
  const items = course ? gradableItems(course) : []
  const members = (data.enrollments[courseId] ?? []).filter((member) => member.status === 'active')
  const gradesOf = (studentId) => data.grades[courseId]?.[studentId]

  // подписи столбцов: «ДЗ 1», «Тест 1» — нумерация по типу
  const counters = { homework: 0, test: 0 }
  const columns = items.map((item) => {
    counters[item.type] += 1
    return { item, label: `${item.type === 'homework' ? 'ДЗ' : 'Тест'} ${counters[item.type]}` }
  })

  const rows = members.map((member) => ({
    member,
    name: people[member.studentId].name,
    avg: averageScore(gradesOf(member.studentId), items),
    done: gradedCount(gradesOf(member.studentId), items),
  })).map((row) => ({ ...row, status: avgStatus(row.avg) }))

  // сводные показатели
  const courseAvg = mean(rows.map((row) => row.avg).filter((value) => value !== null))
  const progressAvg = mean(members.map((member) => member.progress))
  const lagging = rows.filter((row) => row.status === 'low').length

  const testCells = []
  const distribution = BUCKETS.map(() => 0)
  for (const row of rows) {
    for (const item of items) {
      const score = gradesOf(row.member.studentId)?.[item.id]
      const ratio = scoreRatio(score, item)
      if (ratio === null) continue
      distribution[bucketOf(Math.round(ratio * 10))] += 1
      if (item.type === 'test') testCells.push(score >= item.passScore)
    }
  }
  const testsPassed = testCells.filter(Boolean).length
  const testsTaken = testCells.length
  // все тесты курса у всех активных студентов — и сданные, и ещё не выполненные
  const testsTotal = items.filter((item) => item.type === 'test').length * members.length
  const maxBucket = Math.max(1, ...distribution)
  const worksCount = distribution.reduce((sum, value) => sum + value, 0)

  const moduleShare = (course?.modules ?? []).map((module, index, all) => {
    const threshold = ((index + 1) / all.length) * 100
    const done = members.filter((member) => member.progress >= threshold - 0.01).length
    return { id: module.id, title: `Модуль ${index + 1}`, full: module.title, value: members.length ? Math.round((done / members.length) * 100) : 0 }
  })

  const stats = [
    { value: courseAvg === null ? '—' : formatScore(courseAvg), label: 'средний балл по курсу (из 10) · по выполненным работам' },
    { value: progressAvg === null ? '—' : `${Math.round(progressAvg)}%`, label: 'средний прогресс · пройдено материалов курса' },
    {
      value: testsTotal ? `${Math.round((testsTaken / testsTotal) * 100)}%` : '—',
      label: `прохождение тестов · выполнено ${testsTaken} из ${testsTotal}`,
    },
    {
      value: String(lagging),
      label: `${plural(lagging, 'студент отстаёт', 'студента отстают', 'студентов отстают')} · средний ниже ${formatScore(LAGGING_AVG)}`,
      alert: true,
    },
  ]

  const handleExport = () => {
    const header = ['Студент', ...columns.map((column) => `${column.label}: ${column.item.title} (из ${itemMax(column.item)})`), 'Средний по выполненным (из 10)']
    const body = rows.map((row) => [
      row.name,
      ...columns.map((column) => gradesOf(row.member.studentId)?.[column.item.id] ?? ''),
      row.avg === null ? '' : formatScore(row.avg),
    ])
    downloadCsv(`journal-${courseId}.csv`, [header, ...body])
  }

  return (
    <TeacherLayout>
      <PageHeader
        title="Журнал и статистика"
        right={
          <>
            <Select
              className="gb__filter"
              aria-label="Курс"
              value={courseId}
              options={data.courses.map((item) => ({ value: item.id, label: item.title }))}
              onChange={(event) => setCourseId(event.target.value)}
            />
            <Button kind="secondary" onClick={handleExport} disabled={rows.length === 0}>
              Экспорт в CSV
            </Button>
          </>
        }
      />

      <div className="gb__stats">
        {stats.map((stat) => (
          <div key={stat.label} className={stat.alert ? 'gb__stat gb__stat--alert' : 'gb__stat'}>
            <div className="gb__stat-value">{stat.value}</div>
            <div className="gb__stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card className="gb__empty">На этом курсе пока нет активных студентов, поэтому журнал пуст.</Card>
      ) : (
        <div className="gb__grid">
          <div className="gb__col">
            <SectionTitle right={<Eyebrow>{rows.length} студ.</Eyebrow>}>Оценки студентов</SectionTitle>
            <Card pad={0}>
              {columns.length === 0 ? (
                <p className="gb__note">В курсе нет тестов и домашних заданий.</p>
              ) : (
                <div className="gb__scroll">
                  <table className="gb__table">
                    <caption className="visually-hidden">Журнал оценок по курсу «{course.title}»</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="gb__name-head">
                          Студент
                        </th>
                        {columns.map((column) => (
                          <th key={column.item.id} scope="col" className="gb__col-head" title={column.item.title}>
                            {column.label}
                            <span className="gb__max">из {itemMax(column.item)}</span>
                          </th>
                        ))}
                        <th scope="col" className="gb__col-head" title="Среднее по выполненным работам, шкала 10">
                          Средний
                          <span className="gb__max">по выполненным</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.member.studentId} className={row.status ? `gb__row gb__row--${row.status}` : 'gb__row'}>
                          <th scope="row" className="gb__name">
                            {shortName(row.name)}
                            {row.status && (
                              <span className="visually-hidden"> {row.status === 'low' ? '— отстаёт' : '— отличник'}</span>
                            )}
                          </th>
                          {columns.map((column) => {
                            const score = gradesOf(row.member.studentId)?.[column.item.id]
                            const tone = cellTone(scoreRatio(score, column.item))
                            return (
                              <td key={column.item.id} className={`gb__cell gb__cell--${tone}`}>
                                {tone === 'none' ? (
                                  <>
                                    —<span className="visually-hidden"> не сдано</span>
                                  </>
                                ) : (
                                  score
                                )}
                              </td>
                            )
                          })}
                          <td className="gb__avg">
                            {row.avg === null ? '—' : formatScore(row.avg)}
                            {row.avg !== null && (
                              <span className="gb__max">
                                по {row.done} {plural(row.done, 'работе', 'работам', 'работам')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="gb__legend">
                <span>
                  <i className="gb__dot gb__dot--good" />
                  от 80% — хорошо
                </span>
                <span>
                  <i className="gb__dot gb__dot--mid" />
                  60–79% — удовлетворительно
                </span>
                <span>
                  <i className="gb__dot gb__dot--low" />
                  ниже 60% — требует внимания
                </span>
                <span>— не сдано</span>
                <span>
                  <i className="gb__dot gb__dot--low" />
                  Отстаёт — средний ниже {LAGGING_AVG}
                </span>
                <span>
                  <i className="gb__dot gb__dot--top" />
                  Отличник — средний от {EXCELLENT_AVG}
                </span>
              </div>
            </Card>
          </div>

          <div className="gb__col">
            <SectionTitle right={<Eyebrow>{worksCount} оценок</Eyebrow>}>Распределение оценок</SectionTitle>
            <Card>
              <div className="bars" role="img" aria-label={`Распределение оценок: ${BUCKETS.map((label, i) => `${label} — ${distribution[i]}`).join(', ')}`}>
                {BUCKETS.map((label, index) => (
                  <div key={label} className="bars__col">
                    <span className="bars__value">{distribution[index]}</span>
                    <div
                      className={`bars__bar ${index === 0 ? 'bars__bar--low' : index === 3 ? 'bars__bar--top' : ''}`}
                      style={{ height: `${(distribution[index] / maxBucket) * 100}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="bars__labels" aria-hidden="true">
                {BUCKETS.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
              <div className="gb__caption">Количество оценок по баллам (шкала 10) · все задания курса</div>
            </Card>

            <SectionTitle>Результаты тестов</SectionTitle>
            <Card>
              <div className="gb__donut">
                <Donut passed={testsPassed} total={testsTotal} />
                <ul className="gb__donut-legend">
                  <li>
                    <i className="gb__dot gb__dot--blue" /> Сдано: {testsPassed}
                  </li>
                  <li>
                    <i className="gb__dot gb__dot--low" /> Ниже порога: {testsTaken - testsPassed}
                  </li>
                  <li>
                    <i className="gb__dot gb__dot--track" /> Не выполнено: {testsTotal - testsTaken}
                  </li>
                  <li className="gb__caption">Из {testsTotal} тестов курса · порог — проходной балл теста</li>
                </ul>
              </div>
            </Card>

            <SectionTitle>Прохождение по модулям</SectionTitle>
            <Card>
              {moduleShare.length === 0 ? (
                <p className="gb__note">В курсе нет модулей.</p>
              ) : (
                <ul className="modules">
                  {moduleShare.map((module) => (
                    <li key={module.id} className="modules__item" title={module.full}>
                      <span className="modules__label">{module.title}</span>
                      <ProgressBar value={module.value} height={8} label={`${module.title}: ${module.full}`} />
                      <span className="modules__value">{module.value}%</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="gb__caption">Доля студентов, завершивших модуль (по общему прогрессу)</div>
            </Card>
          </div>
        </div>
      )}
    </TeacherLayout>
  )
}
