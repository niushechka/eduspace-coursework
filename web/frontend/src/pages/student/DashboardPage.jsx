import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/Button'
import Card from '../../components/Card'
import CourseCover from '../../components/CourseCover'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Tag from '../../components/Tag'
import { useAuth } from '../../context/useAuth'
import { useStudentData } from '../../context/useStudentData'
import { greeting, pluralize } from '../../utils/format'
import { formatDeadlineShort, itemPath } from '../../utils/learning'
import './DashboardPage.css'

function stepLabel(entry) {
  if (entry.enrollment?.status === 'completed') return 'Курс завершён · сертификат готов'
  const total = entry.progress?.total ?? 0
  if (entry.current) return entry.current.title
  return `Уроков: ${total}`
}

function gradeTone(status) {
  if (status === 'accepted' || status === 'passed') return 'blue'
  if (status === 'rework' || status === 'failed' || status === 'invalid') return 'truffle'
  return 'neutral'
}

function gradeDefaultNote(grade) {
  if (grade.note) return grade.note
  if (grade.status === 'rework') return 'Отправлено на доработку'
  if (grade.status === 'invalid') return 'Не засчитан — нарушение правил'
  if (grade.status === 'failed') return 'Не зачтено'
  if (grade.status === 'accepted' || grade.status === 'passed') return 'Зачтено'
  return ''
}

export default function DashboardPage() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useStudentData()
  const [hour] = useState(() => new Date().getHours())

  const { dashboard, courses } = data
  const enrolledCourses = (courses ?? []).filter(
    (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
  )
  const active = enrolledCourses.find((entry) => entry.current) ?? enrolledCourses[0] ?? null
  const current = active?.current ?? null
  const progress = active?.progress ?? { done: 0, total: 0, percent: 0 }

  const weeklyLessons = dashboard?.stats?.weeklyLessons ?? 0
  const deadlines = dashboard?.deadlines ?? []
  const recentGrades = dashboard?.recentGrades ?? []

  const subtitle = active
    ? `На этой неделе вы прошли ${pluralize(weeklyLessons, 'урок', 'урока', 'уроков')}. ` +
      (progress.done < progress.total
        ? `До конца курса «${active.course.title}» осталось ${pluralize(progress.total - progress.done, 'урок', 'урока', 'уроков')}.`
        : `Курс «${active.course.title}» пройден полностью.`)
    : loading
      ? 'Загружаем ваши курсы…'
      : 'Запишитесь на курс в каталоге, чтобы начать обучение.'

  const resumeTo = active
    ? current
      ? itemPath(active.course.id, current)
      : `/courses/${active.course.id}`
    : '/catalog'

  return (
    <StudentLayout>
      <PageHeader title={`${greeting(hour)}, ${user.firstName}`} sub={subtitle} />

      {error && courses.length === 0 ? (
        <Card>
          <h2 className="dash__empty-title">Не удалось загрузить данные кабинета</h2>
          <p className="dash__empty-text">{error}</p>
          <Button kind="secondary" size="sm" onClick={reload}>
            Повторить
          </Button>
        </Card>
      ) : (
        <>
          <div className="dash__grid">
            {loading && courses.length === 0 ? (
              <Card className="dash__empty">
                <p className="dash__empty-text" role="status">
                  Загружаем учебный план…
                </p>
              </Card>
            ) : active ? (
              <section className="resume" aria-label="Продолжить обучение">
                <CourseCover
                  variant={active.course.cover ?? active.course.id % 6}
                  height="100%"
                  radius={0}
                  label="Продолжить"
                  className="resume__cover"
                />
                <div className="resume__body">
                  <Eyebrow color="var(--footer-muted)">{active.course.title}</Eyebrow>
                  <h2 className="resume__title">{current ? current.title : 'Все уроки пройдены'}</h2>
                  <div className="resume__sub">
                    {current?.type === 'lesson'
                      ? 'Следующий урок по программе'
                      : current?.type === 'test'
                        ? 'Тест по пройденному модулю'
                        : current?.type === 'homework'
                          ? 'Домашнее задание модуля'
                          : 'Можно вернуться к любому уроку'}
                  </div>
                  <div className="resume__progress">
                    <ProgressBar
                      value={progress.percent}
                      dark
                      height={8}
                      label={`Прогресс по курсу «${active.course.title}»`}
                    />
                    <Eyebrow color="var(--pal)">
                      {progress.done} / {progress.total}
                    </Eyebrow>
                  </div>
                  <div className="resume__action">
                    <Button to={resumeTo}>
                      {current?.type === 'test'
                        ? 'Перейти к тесту'
                        : current?.type === 'homework'
                          ? 'Перейти к заданию'
                          : 'Продолжить урок'}
                    </Button>
                  </div>
                </div>
              </section>
            ) : (
              <Card className="dash__empty">
                <h2 className="dash__empty-title">Вы пока не записаны на курсы</h2>
                <p className="dash__empty-text">
                  Выберите курс в каталоге и подайте заявку — преподаватель подтвердит запись.
                </p>
                <Button to="/catalog">Открыть каталог</Button>
              </Card>
            )}

            <Card>
              <SectionTitle>Ближайшие сроки</SectionTitle>
              {deadlines.length === 0 ? (
                <p className="dash__muted">Ближайших дедлайнов нет.</p>
              ) : (
                <ul className="deadlines">
                  {deadlines.map((item) => (
                    <li key={`${item.course.id}-${item.homeworkId}`} className="deadlines__item">
                      <Link to={`/courses/${item.course.id}/homework/${item.homeworkId}`} className="deadlines__link">
                        <span>
                          <span className="deadlines__title">{item.title}</span>
                          <span className="deadlines__course">{item.course.title}</span>
                        </span>
                        <Tag tone={item.overdue ? 'truffle' : 'flame'}>
                          {item.overdue ? 'просрочено' : formatDeadlineShort(item.dueAt)}
                        </Tag>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="dash__grid dash__grid--lower">
            <section aria-labelledby="my-courses-title">
              <div className="dash__heading" id="my-courses-title">
                <SectionTitle
                  right={
                    <Button kind="ghost" to="/catalog">
                      Все курсы →
                    </Button>
                  }
                >
                  Мои курсы
                </SectionTitle>
              </div>
              <Card pad={0}>
                {enrolledCourses.length === 0 ? (
                  <p className="dash__muted">Пока нет курсов, на которые вы записаны.</p>
                ) : (
                  <ul className="course-rows">
                    {enrolledCourses.map((entry) => {
                      const p = entry.progress ?? { percent: 0 }
                      const to = entry.current
                        ? itemPath(entry.course.id, entry.current)
                        : `/courses/${entry.course.id}`
                      return (
                        <li key={entry.course.id} className="course-rows__item">
                          <Link to={to} className="course-rows__link">
                            <CourseCover variant={entry.course.cover ?? entry.course.id % 6} height={56} />
                            <span className="course-rows__text">
                              <span className="course-rows__title">{entry.course.title}</span>
                              <span className="course-rows__sub">{stepLabel(entry)}</span>
                            </span>
                            <span className="course-rows__progress">
                              <ProgressBar value={p.percent} label={`Прогресс по курсу «${entry.course.title}»`} />
                              <Eyebrow color="var(--abyss)">{p.percent}%</Eyebrow>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
            </section>

            <section aria-labelledby="grades-title">
              <div className="dash__heading" id="grades-title">
                <SectionTitle>Последние оценки</SectionTitle>
              </div>
              <Card>
                {recentGrades.length === 0 ? (
                  <p className="dash__muted">Оценок пока нет.</p>
                ) : (
                  <ul className="grades">
                    {recentGrades.map((grade, index) => (
                      <li key={`${grade.title}-${index}`} className="grades__item">
                        <div className="grades__head">
                          <span className="grades__title">{grade.title}</span>
                          <Tag tone={gradeTone(grade.status)}>
                            {grade.score !== null && grade.score !== undefined && grade.max
                              ? `${grade.score} / ${grade.max}`
                              : '—'}
                          </Tag>
                        </div>
                        <div className="grades__note">{gradeDefaultNote(grade)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          </div>
        </>
      )}
    </StudentLayout>
  )
}
