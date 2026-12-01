import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as teacherApi from '../../api/teacher'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { plural } from '../../utils/format'
import { LAGGING_AVG, formatScore,
  correctOfTotal,
  formatTenScore,
  passTone,
  scoreOnTen,
  scoreRatio,
  shortName,
} from '../../utils/teacher'
import './GradebookPage.css'

const BUCKETS = ['0–3', '4–5', '6–7', '8–9', '10']
const bucketOf = (value) => (value <= 3 ? 0 : value <= 5 ? 1 : value <= 7 ? 2 : value <= 9 ? 3 : 4)
const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)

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
  const { data, loading: teacherLoading, loadCourse, loadCourseStudents } = useTeacherData()
  const [searchParams] = useSearchParams()
  const requestedCourse = searchParams.get('course')
  const [pickedCourseId, setPickedCourseId] = useState('')

  const activeCourseId = pickedCourseId
    ? Number(pickedCourseId)
    : data.courses.find((item) => String(item.id) === String(requestedCourse))?.id ?? data.courses[0]?.id ?? null

  const [gbState, setGbState] = useState({ courseId: null, payload: null, error: '' })

  useEffect(() => {
    if (!activeCourseId) return undefined
    let active = true
    Promise.all([
      teacherApi.getGradebook(activeCourseId),
      loadCourse(activeCourseId).catch(() => null),
      loadCourseStudents(activeCourseId).catch(() => null),
    ])
      .then(([payload]) => {
        if (active) setGbState({ courseId: activeCourseId, payload, error: '' })
      })
      .catch((err) => {
        if (active) {
          setGbState({
            courseId: activeCourseId,
            payload: null,
            error: err instanceof Error ? err.message : 'Не удалось загрузить журнал',
          })
        }
      })
    return () => {
      active = false
    }
  }, [activeCourseId, loadCourse, loadCourseStudents])

  const ready = !activeCourseId || gbState.courseId === activeCourseId
  const payload = ready ? gbState.payload : null
  const gbError = ready ? gbState.error : ''

  const courseDetail = activeCourseId ? data.courseDetails?.[activeCourseId] : null
  const courseSummary = activeCourseId ? data.courses.find((c) => c.id === activeCourseId) : null
  const courseTitle = payload?.course?.title ?? courseDetail?.title ?? courseSummary?.title ?? 'Курс'
  const items = payload?.items ?? []
  const rows = payload?.rows ?? []
  const testStats = payload?.testStats ?? {}
  const members = (activeCourseId ? data.courseStudents?.[activeCourseId]?.items : null) ?? []
  const activeMembers = members.filter((m) => m.status === 'active')

  const counters = { homework: 0, test: 0 }
  const columns = items.map((item) => {
    counters[item.type] += 1
    return { item, label: `${item.type === 'homework' ? 'ДЗ' : 'Тест'} ${counters[item.type]}` }
  })

  const courseAvg = mean(rows.map((row) => row.avg).filter((value) => value !== null))
  const progressAvg = mean(activeMembers.map((member) => member.progress))
  const lagging = rows.filter((row) => row.avgStatus === 'low').length

  const distribution = BUCKETS.map(() => 0)
  for (const row of rows) {
    for (const item of items) {
      const score = row.grades?.[item.key]
      const ratio = scoreRatio(score, item)
      if (ratio === null) continue
      // Та же нормировка к шкале 10, что и в среднем (ratio * 10); корзины целочисленные,
      // поэтому дробное значение (например, 2 из 3 → 6,7) округляется до ближайшего целого.
      distribution[bucketOf(Math.round(ratio * 10))] += 1
    }
  }
  const testsPassed = Object.values(testStats).reduce((s, t) => s + (t.passed ?? 0), 0)
  const testsTaken = Object.values(testStats).reduce((s, t) => s + (t.students ?? 0), 0)
  const testsCount = items.filter((item) => item.type === 'test').length
  const testsTotal = testsCount * rows.length
  const maxBucket = Math.max(1, ...distribution)
  const worksCount = distribution.reduce((sum, value) => sum + value, 0)

  const moduleShare = (courseDetail?.modules ?? []).map((module, index, all) => {
    const threshold = ((index + 1) / all.length) * 100
    const done = activeMembers.filter((member) => member.progress >= threshold - 0.01).length
    return {
      id: module.id,
      title: `Модуль ${index + 1}`,
      full: module.title,
      value: activeMembers.length ? Math.round((done / activeMembers.length) * 100) : 0,
    }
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
    const header = [
      'Студент',
      ...columns.map((column) => `${column.label}: ${column.item.title} (из ${column.item.max})`),
      'Средний по выполненным (из 10)',
    ]
    const body = rows.map((row) => [
      row.name,
      ...columns.map((column) => row.grades?.[column.item.key] ?? ''),
      row.avg === null ? '' : formatScore(row.avg),
    ])
    downloadCsv(`journal-${activeCourseId}.csv`, [header, ...body])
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
              value={activeCourseId ? String(activeCourseId) : ''}
              options={
                data.courses.length > 0
                  ? data.courses.map((item) => ({ value: String(item.id), label: item.title }))
                  : [{ value: '', label: teacherLoading ? 'Загрузка…' : 'Нет курсов' }]
              }
              onChange={(event) => setPickedCourseId(event.target.value)}
            />
            <Button kind="secondary" onClick={handleExport} disabled={rows.length === 0}>
              Экспорт в CSV
            </Button>
          </>
        }
      />

      {!ready ? (
        <Card className="gb__empty">
          <span role="status">Загружаем журнал…</span>
        </Card>
      ) : gbError ? (
        <Card className="gb__empty">{gbError}</Card>
      ) : (
        <>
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
                        <caption className="visually-hidden">Журнал оценок по курсу «{courseTitle}»</caption>
                        <thead>
                          <tr>
                            <th scope="col" className="gb__name-head">
                              Студент
                            </th>
                            {columns.map((column) => (
                              <th key={column.item.key} scope="col" className="gb__col-head" title={column.item.title}>
                                {column.label}
                                <span className="gb__max">из {column.item.type === 'test' ? 10 : column.item.max}</span>
                              </th>
                            ))}
                            <th scope="col" className="gb__col-head" title="Среднее по выполненным работам, шкала 10">
                              Средний
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.studentId} className={row.avgStatus ? `gb__row gb__row--${row.avgStatus}` : 'gb__row'}>
                              <th scope="row" className="gb__name">
                                <Link
                                  className="person-link"
                                  to={`/teacher/students/${row.studentId}?course=${activeCourseId}`}
                                  title={row.name}
                                >
                                  {shortName(row.name)}
                                </Link>
                                {row.avgStatus && (
                                  <span className="visually-hidden">
                                    {' '}
                                    {row.avgStatus === 'low' ? '— отстаёт' : '— отличник'}
                                  </span>
                                )}
                              </th>
                              {columns.map((column) => {
                                const score = row.grades?.[column.item.key]
                                const tone = passTone(scoreRatio(score, column.item), {
                                  isTest: column.item.type === 'test',
                                  passed: row.passed?.[column.item.key],
                                })
                                const correctLabel = column.item.type === 'test' ? correctOfTotal(score, column.item) : null
                                return (
                                  <td
                                    key={column.item.key}
                                    className={`gb__cell gb__cell--${tone}`}
                                    title={
                                      tone === 'none' || !correctLabel
                                        ? undefined
                                        : `Правильных ответов: ${correctLabel}`
                                    }
                                  >
                                    {tone === 'none' ? (
                                      <>
                                        —<span className="visually-hidden"> не сдано</span>
                                      </>
                                    ) : column.item.type === 'test' ? (
                                      <>
                                        {formatTenScore(scoreOnTen(score, column.item))}
                                        {correctLabel && (
                                          <span className="gb__correct">
                                            <span className="visually-hidden"> правильных ответов: </span>
                                            {correctLabel}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      score
                                    )}
                                  </td>
                                )
                              })}
                              <td
                                className="gb__avg"
                                title={
                                  row.avg === null
                                    ? undefined
                                    : `По ${row.gradedCount} ${plural(row.gradedCount, 'работе', 'работам', 'работам')}`
                                }
                              >
                                {row.avg === null ? '—' : formatScore(row.avg)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>

              <div className="gb__col">
                <SectionTitle right={<Eyebrow>{worksCount} оценок</Eyebrow>}>Распределение оценок</SectionTitle>
                <Card>
                  <div
                    className="bars"
                    role="img"
                    aria-label={`Распределение оценок: ${BUCKETS.map((label, i) => `${label} — ${distribution[i]}`).join(', ')}`}
                  >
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
                  <div className="gb__caption">Количество оценок по баллам (шкала 10) - все задания курса</div>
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
                        <i className="gb__dot gb__dot--low" /> Ниже порога: {Math.max(0, testsTaken - testsPassed)}
                      </li>
                      <li>
                        <i className="gb__dot gb__dot--track" /> Не выполнено: {Math.max(0, testsTotal - testsTaken)}
                      </li>
                      <li className="gb__caption">Всего {testsTotal} {plural(testsTotal, 'прохождение', 'прохождения', 'прохождений')} (студент × тест): {rows.length}{' '}
                        {plural(rows.length, 'студент', 'студента', 'студентов')} × {testsCount}{' '}
                        {plural(testsCount, 'тест', 'теста', 'тестов')} · порог — проходной балл каждого теста
                      </li>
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
        </>
      )}
    </TeacherLayout>
  )
}
