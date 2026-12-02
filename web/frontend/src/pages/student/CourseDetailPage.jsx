import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fetchCourse } from '../../api/catalog'
import Button from '../../components/Button'
import Card from '../../components/Card'
import CourseCover from '../../components/CourseCover'
import EnrollConfirmDialog from '../../components/EnrollConfirmDialog'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import PageShell from '../../components/PageShell'
import Tag from '../../components/Tag'
import { useAuth } from '../../context/useAuth'
import { useStudentData } from '../../context/useStudentData'
import { enrollDialogFor, resolveEnrollConfirm } from '../../utils/enrollDialog'
import { pluralize } from '../../utils/format'
import './CourseDetailPage.css'

const itemLabel = {
  lesson: 'Урок',
  test: 'Тест',
  homework: 'ДЗ',
}

/**
 * Публичная страница курса из каталога: описание, преподаватель, программа, запись.
 * Записанный студент может перейти к обучению; остальные видят CTA заявки / входа.
 */
export default function CourseDetailPage() {
  const navigate = useNavigate()
  const { courseId } = useParams()
  const { user: account, logout } = useAuth()
  const student = account?.role === 'student' ? account : null
  const { data, requestEnrollment, cancelEnrollment } = useStudentData()

  const [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [enrollOpen, setEnrollOpen] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchCourse(courseId)
      .then((detail) => {
        if (active) {
          setCourse(detail)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!active) return
        setCourse(null)
        setLoading(false)
        setError(
          err?.status === 404
            ? 'Курс не найден или недоступен'
            : err instanceof Error
              ? err.message
              : 'Не удалось загрузить курс',
        )
      })
    return () => {
      active = false
    }
  }, [courseId])

  const closeEnrollDialog = () => {
    if (busy) return
    setEnrollOpen(false)
  }

  const confirmEnroll = async () => {
    if (!course || busy) return
    const { mode } = enrollDialogFor(account, course.title)
    setActionError('')
    setBusy(true)
    try {
      await resolveEnrollConfirm({
        mode,
        course,
        navigate,
        logout,
        onEnroll: mode === 'enroll' ? (item) => requestEnrollment(item.id) : undefined,
      })
      setEnrollOpen(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось подать заявку на курс')
      setEnrollOpen(false)
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async () => {
    if (!course || busy) return
    setActionError('')
    setBusy(true)
    try {
      await cancelEnrollment(course.id)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось отменить запись')
    } finally {
      setBusy(false)
    }
  }

  const enrollment = course ? data.enrollments?.[course.id] : null

  const cta = () => {
    if (!course) return null
    if (!account) {
      return <Button onClick={() => setEnrollOpen(true)}>Записаться</Button>
    }
    if (!student) {
      return <Button onClick={() => setEnrollOpen(true)}>Записать на курс</Button>
    }
    if (enrollment?.uiStatus === 'enrolled') {
      return (
        <div className="course-detail__cta-row">
          <Tag tone="blue">Вы записаны</Tag>
          <Button to={`/courses/${course.id}`}>Перейти к обучению</Button>
        </div>
      )
    }
    if (enrollment?.uiStatus === 'pending') {
      return (
        <div className="course-detail__cta-row">
          <Tag tone="flame">Заявка на рассмотрении</Tag>
          <Button kind="ghost" disabled={busy} onClick={handleCancel}>
            Отозвать заявку
          </Button>
        </div>
      )
    }
    if (enrollment?.status === 'expelled') {
      return <Tag tone="truffle">Вы исключены с курса</Tag>
    }
    return (
      <Button disabled={busy} onClick={() => setEnrollOpen(true)}>
        Записаться
      </Button>
    )
  }

  return (
    <PageShell publicChrome>
      <div className="course-detail">
        <p className="course-detail__back">
          <Link className="course-detail__back-link" to="/catalog">
            ← К каталогу
          </Link>
        </p>

        {loading ? (
          <Card>
            <div role="status">Загружаем курс…</div>
          </Card>
        ) : error ? (
          <Card>
            <div className="course-detail__empty-title">{error}</div>
            <p className="course-detail__empty-text">Вернитесь в каталог и выберите другой курс.</p>
            <Button kind="secondary" to="/catalog">
              Открыть каталог
            </Button>
          </Card>
        ) : (
          <>
            <div className="course-detail__hero">
              <CourseCover
                className="course-detail__cover"
                variant={course.cover}
                height={180}
                label={course.coverLabel}
                radius={0}
              />
              <div className="course-detail__intro">
                <Eyebrow>{course.category}</Eyebrow>
                <PageHeader
                  title={course.title}
                  sub={`${course.teacherFullName || course.teacher} · ${pluralize(course.lessons, 'урок', 'урока', 'уроков')} — ${course.hours} ч — ${course.level}`}
                />
                {course.description && <p className="course-detail__description">{course.description}</p>}
                {actionError && (
                  <p className="course-detail__error" role="alert">
                    {actionError}
                  </p>
                )}
                <div className="course-detail__cta">{cta()}</div>
              </div>
            </div>

            <section className="course-detail__program" aria-labelledby="course-program-title">
              <h2 id="course-program-title" className="course-detail__section-title">
                Программа курса
              </h2>
              {(course.modules ?? []).length === 0 ? (
                <Card>
                  <p className="course-detail__empty-text">Программа пока не опубликована.</p>
                </Card>
              ) : (
                <ol className="course-detail__modules">
                  {course.modules.map((module, index) => (
                    <li key={module.id ?? index} className="course-detail__module">
                      <header className="course-detail__module-head">
                        <span className="course-detail__module-num">Модуль {module.number ?? index + 1}</span>
                        <h3 className="course-detail__module-title">{module.title}</h3>
                      </header>
                      <ul className="course-detail__items">
                        {(module.items ?? []).map((item) => (
                          <li key={`${item.type}-${item.id}`} className="course-detail__item">
                            <span className="course-detail__item-type">{itemLabel[item.type] ?? item.type}</span>
                            <span className="course-detail__item-title">{item.title}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <aside className="course-detail__facts" aria-label="Параметры курса">
              <div>
                <Eyebrow>Студентов</Eyebrow>
                <div className="course-detail__fact">{course.students}</div>
              </div>
              <div>
                <Eyebrow>Уровень</Eyebrow>
                <div className="course-detail__fact">{course.level}</div>
              </div>
              <div>
                <Eyebrow>Длительность</Eyebrow>
                <div className="course-detail__fact">{course.hours} ч</div>
              </div>
            </aside>
          </>
        )}
      </div>

      {enrollOpen ? (
        <EnrollConfirmDialog
          course={course}
          account={account}
          busy={busy}
          onCancel={closeEnrollDialog}
          onConfirm={confirmEnroll}
        />
      ) : null}
    </PageShell>
  )
}
