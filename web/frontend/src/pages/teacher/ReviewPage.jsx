import { useState } from 'react'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tabs from '../../components/Tabs'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { people, sampleFiles, submissionStatusMeta } from '../../data/teacherData'
import { formatSize } from '../../utils/format'
import { courseItems, formatDue, shortName } from '../../utils/teacher'
import './ReviewPage.css'

const statusTabs = ['review', 'rework', 'accepted']

const verdicts = [
  { value: 'accepted', label: 'Принято' },
  { value: 'rework', label: 'На доработку' },
]

/** Форма оценки: баллы, статус, комментарий студенту. */
function ReviewForm({ submission, max, hasNext, onSave }) {
  const [grade, setGrade] = useState(submission.grade === null ? '' : String(submission.grade))
  const [verdict, setVerdict] = useState(submission.status === 'rework' ? 'rework' : 'accepted')
  const [feedback, setFeedback] = useState(submission.feedback)
  const [errors, setErrors] = useState({})

  const validate = () => {
    const next = {}
    const text = grade.trim()
    if (verdict === 'accepted' && !text) next.grade = 'Поставьте оценку, чтобы принять работу'
    else if (text && (!/^\d+$/.test(text) || Number(text) > max)) next.grade = `Целое число от 0 до ${max}`
    if (verdict === 'rework' && !feedback.trim()) next.feedback = 'Объясните студенту, что нужно исправить'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = (openNext) => (event) => {
    event.preventDefault()
    if (!validate()) return
    onSave(
      { status: verdict, grade: grade.trim() ? Number(grade) : null, feedback: feedback.trim() },
      openNext,
    )
  }

  return (
    <form className="verdict" onSubmit={save(false)} noValidate>
      <SectionTitle>Оценка</SectionTitle>
      <div className="verdict__grid">
        <Field
          label={`Баллы из ${max}`}
          type="number"
          min="0"
          max={max}
          inputMode="numeric"
          value={grade}
          onChange={(event) => {
            setGrade(event.target.value)
            setErrors((prev) => ({ ...prev, grade: '' }))
          }}
          error={errors.grade}
        />
        <div className="verdict__status">
          <span className="field__label" id={`verdict-${submission.id}`}>
            Статус работы
          </span>
          <div className="verdict__toggle" role="group" aria-labelledby={`verdict-${submission.id}`}>
            {verdicts.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={verdict === item.value}
                className={
                  verdict === item.value
                    ? `verdict__btn verdict__btn--on verdict__btn--${item.value}`
                    : 'verdict__btn'
                }
                onClick={() => {
                  setVerdict(item.value)
                  setErrors({})
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <Field
        multiline
        rows={4}
        className="verdict__comment"
        label="Комментарий студенту"
        value={feedback}
        onChange={(event) => {
          setFeedback(event.target.value)
          setErrors((prev) => ({ ...prev, feedback: '' }))
        }}
        error={errors.feedback}
        hint={verdict === 'rework' ? 'Обязателен при возврате на доработку.' : undefined}
      />
      <div className="verdict__actions">
        {hasNext && (
          <Button kind="dark" type="button" onClick={save(true)}>
            Сохранить и открыть следующую
          </Button>
        )}
        <Button kind={hasNext ? 'secondary' : 'dark'} type="submit">
          Сохранить
        </Button>
      </div>
    </form>
  )
}

export default function ReviewPage() {
  const { data, reviewSubmission } = useTeacherData()
  const [courseFilter, setCourseFilter] = useState('all')
  const [tab, setTab] = useState('review')
  const [selectedId, setSelectedId] = useState(null)
  const [openFile, setOpenFile] = useState(null)
  const [flash, setFlash] = useState('')

  const inCourse = data.submissions.filter((item) => courseFilter === 'all' || item.courseId === courseFilter)
  const counts = Object.fromEntries(
    statusTabs.map((status) => [status, inCourse.filter((item) => item.status === status).length]),
  )
  const list = inCourse.filter((item) => item.status === tab)
  const selected = list.find((item) => item.id === selectedId) ?? list[0] ?? null

  const tabItems = [
    { key: 'review', label: `На проверке · ${counts.review}` },
    { key: 'rework', label: `На доработке · ${counts.rework}` },
    { key: 'accepted', label: `Принятые · ${counts.accepted}` },
  ]

  const courseOptions = [
    { value: 'all', label: 'Все курсы' },
    ...data.courses.map((course) => ({ value: course.id, label: course.title })),
  ]

  const describe = (submission) => {
    const course = data.courses.find((item) => item.id === submission.courseId)
    const item = course ? courseItems(course).find((entry) => entry.id === submission.hwId) : null
    return { course, item }
  }

  const handleSave = ({ status, grade, feedback }, openNext) => {
    const index = list.findIndex((item) => item.id === selected.id)
    const next = list[index + 1] ?? list[index - 1] ?? null
    // TODO: PATCH /submissions/:id, когда появится бэкенд
    reviewSubmission(selected.id, { status, grade, feedback })
    setFlash(`Работа «${people[selected.studentId].name}» сохранена: ${submissionStatusMeta[status].label}.`)
    setOpenFile(null)
    if (openNext && next && tab === 'review') setSelectedId(next.id)
    else setSelectedId(null)
  }

  const detail = selected ? describe(selected) : null
  const person = selected ? people[selected.studentId] : null
  const member = selected
    ? (data.enrollments[selected.courseId] ?? []).find((m) => m.studentId === selected.studentId)
    : null
  const file = selected ? sampleFiles[selected.hwId] : null
  const max = detail?.item?.max ?? 10

  return (
    <TeacherLayout>
      <PageHeader
        title="Проверка работ"
        right={
          <Select
            className="review__filter"
            aria-label="Курс"
            value={courseFilter}
            options={courseOptions}
            onChange={(event) => {
              setCourseFilter(event.target.value)
              setSelectedId(null)
            }}
          />
        }
      />

      <Tabs
        items={tabItems}
        active={tab}
        label="Статусы работ"
        onChange={(key) => {
          setTab(key)
          setSelectedId(null)
          setOpenFile(null)
        }}
      />

      {flash && (
        <p className="review__flash" role="status">
          {flash}
        </p>
      )}

      {list.length === 0 ? (
        <Card className="review__empty">
          {tab === 'review' ? 'Все работы проверены — новых нет.' : 'В этом разделе пока нет работ.'}
        </Card>
      ) : (
        <div className="review">
          <ul className="queue" aria-label="Очередь работ">
            {list.map((item) => {
              const { course, item: hw } = describe(item)
              const active = item.id === selected.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={active ? 'queue__item queue__item--active' : 'queue__item'}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(item.id)
                      setOpenFile(null)
                    }}
                  >
                    <span className="queue__top">
                      <span className="queue__name">{shortName(people[item.studentId].name)}</span>
                      <span className="queue__when">{item.sentAt}</span>
                    </span>
                    <span className="queue__sub">
                      {hw?.title ?? 'Задание удалено'} · {course?.title} · Попытка {item.attempt}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="review__detail">
            <Card>
              <div className="work__head">
                <div className="work__who">
                  <Avatar name={person.name} size={40} tone={Number(selected.studentId.slice(1))} />
                  <div className="work__who-text">
                    <div className="work__name">{person.name}</div>
                    <div className="work__sub">
                      {person.email}
                      {member ? ` · прогресс по курсу ${member.progress}%` : ''}
                    </div>
                  </div>
                </div>
                <Tag tone={selected.onTime ? 'flame' : 'truffle'}>
                  Попытка {selected.attempt} · {selected.onTime ? 'в срок' : 'после срока'}
                </Tag>
              </div>
              <h2 className="work__title">{detail.item?.title ?? 'Задание удалено'}</h2>
              <div className="work__meta">
                {detail.course?.title}
                {detail.item ? ` · ${detail.item.moduleTitle}` : ''} · сдано {selected.sentAt}
                {detail.item ? `, срок — ${formatDue(detail.item.due)}` : ''}
              </div>
              <div className="work__files">
                <Tag>
                  {file.name} · {formatSize(file.size)}
                </Tag>
                <Button
                  kind="ghost"
                  size="sm"
                  aria-expanded={openFile === selected.id}
                  onClick={() => setOpenFile(openFile === selected.id ? null : selected.id)}
                >
                  {openFile === selected.id ? 'Скрыть работу' : 'Открыть работу'}
                </Button>
              </div>
              {openFile === selected.id && <pre className="work__preview">{file.text}</pre>}
              {selected.studentNote && (
                <blockquote className="work__note">«{selected.studentNote}»</blockquote>
              )}
              {selected.status !== 'review' && (
                <div className="work__result">
                  <Tag tone={submissionStatusMeta[selected.status].tone}>
                    {submissionStatusMeta[selected.status].label}
                    {selected.grade !== null ? `, ${selected.grade}/${max}` : ''}
                  </Tag>
                  {selected.reviewedAt && <span className="work__sub">проверено {selected.reviewedAt}</span>}
                </div>
              )}
            </Card>

            <Card>
              <ReviewForm
                key={selected.id}
                submission={selected}
                max={max}
                hasNext={tab === 'review' && list.length > 1}
                onSave={handleSave}
              />
            </Card>

            {selected.previous.length > 0 && (
              <ul className="history" aria-label="Предыдущие попытки">
                {selected.previous.map((attempt) => (
                  <li key={attempt.n}>
                    Попытка {attempt.n} · {attempt.date} ·{' '}
                    <span className="history__status">
                      {submissionStatusMeta[attempt.status].label}, {attempt.grade}/{max}
                    </span>{' '}
                    — «{attempt.feedback}»
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </TeacherLayout>
  )
}
