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
import { deadlines, recentGrades } from '../../data/student'
import { greeting, pluralize } from '../../utils/format'
import {
  continuePath,
  courseProgress,
  currentItem,
  enrolledCourses,
  isCourseCompleted,
  learningTarget,
} from '../../utils/learning'
import './DashboardPage.css'

/** Короткая подпись текущего шага курса: «Урок 6 из 28». */
function stepLabel(data, course) {
  if (isCourseCompleted(data, course.slug)) return 'Курс завершён · сертификат готов'
  const current = currentItem(data, course.slug)
  const { total } = courseProgress(data, course.slug)
  if (!current) return `Уроков: ${total}`
  return current.type === 'lesson' ? `Урок ${current.lessonNo} из ${total}` : current.title
}

export default function DashboardPage() {
  const { user } = useAuth()
  const { data } = useStudentData()
  const [hour] = useState(() => new Date().getHours())

  const target = learningTarget(data)
  const active = target?.course
  const current = active ? currentItem(data, active.slug) : null
  const progress = active ? courseProgress(data, active.slug) : null
  const myCourses = enrolledCourses(data)

  const subtitle = active
    ? `На этой неделе вы прошли ${pluralize(data.weeklyLessons, 'урок', 'урока', 'уроков')}. ` +
      (progress.done < progress.total
        ? `До конца курса «${active.title}» осталось ${pluralize(progress.total - progress.done, 'урок', 'урока', 'уроков')}.`
        : `Курс «${active.title}» пройден полностью.`)
    : 'Запишитесь на курс в каталоге, чтобы начать обучение.'

  return (
    <StudentLayout>
      <PageHeader title={`${greeting(hour)}, ${user.firstName}`} sub={subtitle} />

      <div className="dash__grid">
        {active ? (
          <section className="resume" aria-label="Продолжить обучение">
            <CourseCover variant={active.cover} height="100%" radius={0} label="Продолжить" className="resume__cover" />
            <div className="resume__body">
              <Eyebrow color="var(--footer-muted)">
                {active.title}
                {current ? ` · модуль ${current.moduleNo}` : ''}
              </Eyebrow>
              <h2 className="resume__title">
                {current
                  ? current.type === 'lesson'
                    ? `Урок ${current.lessonNo}. ${current.title}`
                    : current.title
                  : 'Все уроки пройдены'}
              </h2>
              <div className="resume__sub">
                {current?.type === 'lesson'
                  ? `${current.minutes} минут · видео и конспект`
                  : current
                    ? 'Тест по пройденному модулю'
                    : 'Можно вернуться к любому уроку'}
              </div>
              <div className="resume__progress">
                <ProgressBar value={progress.percent} dark height={8} label={`Прогресс по курсу «${active.title}»`} />
                <Eyebrow color="var(--pal)">
                  {progress.done} / {progress.total}
                </Eyebrow>
              </div>
              <div className="resume__action">
                <Button to={target.path}>{current?.type === 'test' ? 'Перейти к тесту' : 'Продолжить урок'}</Button>
              </div>
            </div>
          </section>
        ) : (
          <Card className="dash__empty">
            <h2 className="dash__empty-title">Вы пока не записаны на курсы</h2>
            <p className="dash__empty-text">Выберите курс в каталоге и подайте заявку — преподаватель подтвердит запись.</p>
            <Button to="/catalog">Открыть каталог</Button>
          </Card>
        )}

        <Card>
          <SectionTitle>Ближайшие сроки</SectionTitle>
          <ul className="deadlines">
            {deadlines.map((item) => (
              <li key={item.title} className="deadlines__item">
                <Link to={item.to} className="deadlines__link">
                  <span>
                    <span className="deadlines__title">{item.title}</span>
                    <span className="deadlines__course">{item.course}</span>
                  </span>
                  <Tag tone={item.tone}>{item.when}</Tag>
                </Link>
              </li>
            ))}
          </ul>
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
            {myCourses.length === 0 ? (
              <p className="dash__muted">Пока нет курсов, на которые вы записаны.</p>
            ) : (
              <ul className="course-rows">
                {myCourses.map((course) => {
                  const p = courseProgress(data, course.slug)
                  return (
                    <li key={course.id} className="course-rows__item">
                      <Link to={continuePath(data, course.slug)} className="course-rows__link">
                        <CourseCover variant={course.cover} height={56} />
                        <span className="course-rows__text">
                          <span className="course-rows__title">{course.title}</span>
                          <span className="course-rows__sub">{stepLabel(data, course)}</span>
                        </span>
                        <span className="course-rows__progress">
                          <ProgressBar value={p.percent} label={`Прогресс по курсу «${course.title}»`} />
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
            <ul className="grades">
              {recentGrades.map((grade) => (
                <li key={grade.title} className="grades__item">
                  <div className="grades__head">
                    <span className="grades__title">{grade.title}</span>
                    <Tag tone={grade.tone}>{grade.score}</Tag>
                  </div>
                  <div className="grades__note">{grade.note}</div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </StudentLayout>
  )
}
