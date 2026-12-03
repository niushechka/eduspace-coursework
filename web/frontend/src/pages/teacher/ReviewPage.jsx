import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { canOpenAttachment, downloadAttachment, getExtension, openAttachment, readAttachmentText } from '../../api/attachments'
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
import { formatDateTime, formatSize } from '../../utils/format'
import { courseItems, formatDue, shortName, submissionStatusMeta } from '../../utils/teacher'
import './ReviewPage.css'

const statusTabs = ['review', 'rework', 'accepted']
const TEXT_PREVIEW_EXT = new Set(['txt', 'md', 'csv', 'json', 'py', 'sql', 'js', 'jsx', 'ts', 'tsx', 'css', 'html'])

const verdicts = [
  { value: 'accepted', label: 'Принято' },
  { value: 'rework', label: 'На доработку' },
]

/** Форма оценки: баллы, статус, комментарий студенту. */
function ReviewForm({ submission, max, hasNext, onSave }) {
  const [grade, setGrade] = useState(submission.grade === null || submission.grade === undefined ? '' : String(submission.grade))
  const [verdict, setVerdict] = useState(submission.status === 'rework' ? 'rework' : 'accepted')
  const [feedback, setFeedback] = useState(submission.feedback ?? '')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const validate = () => {
    const next = {}
    const text = grade.trim()
    if (verdict === 'accepted' && !text) next.grade = 'Поставьте оценку, чтобы принять работу'
    else if (text) {
      const value = /^\d+$/.test(text) ? Number(text) : NaN
      if (!Number.isInteger(value) || value < 0 || value > max) {
        next.grade = `Целое неотрицательное число от 0 до ${max}`
      }
    }
    const comment = feedback.trim()
    if (verdict === 'rework' && !comment) next.feedback = 'Объясните студенту, что нужно исправить'
    else if (comment.length > 5000) next.feedback = 'Не более 5000 символов'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = (openNext) => async (event) => {
    event.preventDefault()
    if (saving || !validate()) return
    setSaving(true)
    try {
      await onSave(
        { status: verdict, grade: grade.trim() ? Number(grade) : null, feedback: feedback.trim() },
        openNext,
      )
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        grade: fields.grade ?? '',
        feedback: fields.feedback ?? '',
        form: !fields.grade && !fields.feedback ? err?.message ?? 'Не удалось сохранить оценку' : '',
      })
    } finally {
      setSaving(false)
    }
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
            setErrors((prev) => ({ ...prev, grade: '', form: '' }))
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
        maxLength={5000}
        value={feedback}
        onChange={(event) => {
          setFeedback(event.target.value)
          setErrors((prev) => ({ ...prev, feedback: '', form: '' }))
        }}
        error={errors.feedback}
        hint={verdict === 'rework' ? 'Обязателен при возврате на доработку.' : undefined}
      />
      {errors.form && (
        <p className="editor__error" role="alert">
          {errors.form}
        </p>
      )}
      <div className="verdict__actions">
        {hasNext && (
          <Button kind="dark" type="button" disabled={saving} onClick={save(true)}>
            {saving ? 'Сохраняем…' : 'Сохранить и открыть следующую'}
          </Button>
        )}
        <Button kind={hasNext ? 'secondary' : 'dark'} type="submit" disabled={saving}>
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </Button>
      </div>
    </form>
  )
}

export default function ReviewPage() {
  const { data, loading, error, reload, reviewSubmission } = useTeacherData()
  const [searchParams] = useSearchParams()
  const linked = data.submissions.find((item) => String(item.id) === String(searchParams.get('work')))
  const [courseFilter, setCourseFilter] = useState('all')
  const [pickedTab, setPickedTab] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [preview, setPreview] = useState(null) // { fileId, text, loading, error }
  const [flash, setFlash] = useState('')

  const tab = pickedTab ?? (linked?.status && statusTabs.includes(linked.status) ? linked.status : 'review')
  const activeSelectedId = selectedId ?? linked?.id ?? null

  const inCourse = data.submissions.filter(
    (item) => courseFilter === 'all' || String(item.courseId) === String(courseFilter),
  )
  const counts = Object.fromEntries(
    statusTabs.map((status) => [status, inCourse.filter((item) => item.status === status).length]),
  )
  const list = inCourse.filter((item) => item.status === tab)
  const selected = list.find((item) => item.id === activeSelectedId) ?? list[0] ?? null

  const tabItems = [
    { key: 'review', label: `На проверке — ${counts.review}` },
    { key: 'rework', label: `На доработке — ${counts.rework}` },
    { key: 'accepted', label: `Принятые — ${counts.accepted}` },
  ]

  const courseOptions = [
    { value: 'all', label: 'Все курсы' },
    ...data.courses.map((course) => ({ value: String(course.id), label: course.title })),
  ]

  const describe = (submission) => {
    const course = data.courses.find((item) => item.id === submission.courseId)
    const detail = data.courseDetails?.[submission.courseId] ?? course
    const item = detail ? courseItems(detail).find((entry) => entry.type === 'homework' && entry.id === submission.homeworkId) : null
    return { course, item }
  }

  const handleSave = async ({ status, grade, feedback }, openNext) => {
    const index = list.findIndex((item) => item.id === selected.id)
    const next = list[index + 1] ?? list[index - 1] ?? null
    await reviewSubmission(selected.id, { status, grade, feedback })
    setFlash(`Работа «${selected.studentName}» сохранена: ${submissionStatusMeta[status].label}.`)
    setPreview(null)
    if (openNext && next && tab === 'review') setSelectedId(next.id)
    else setSelectedId(null)
  }

  const handlePreviewText = async (file) => {
    if (preview?.fileId === file.id) {
      setPreview(null)
      return
    }
    setPreview({ fileId: file.id, text: '', loading: true, error: '' })
    try {
      const text = await readAttachmentText(file)
      setPreview({ fileId: file.id, text, loading: false, error: '' })
    } catch (err) {
      setPreview({
        fileId: file.id,
        text: '',
        loading: false,
        error: err instanceof Error ? err.message : 'Не удалось открыть файл',
      })
    }
  }

  const detail = selected ? describe(selected) : null
  const member = selected
    ? (data.courseStudents?.[selected.courseId]?.items ?? []).find((m) => m.studentId === selected.studentId)
    : null
  const max = selected?.max ?? detail?.item?.max ?? 10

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
              setPreview(null)
            }}
          />
        }
      />

      <Tabs
        items={tabItems}
        active={tab}
        label="Статусы работ"
        onChange={(key) => {
          setPickedTab(key)
          setSelectedId(null)
          setPreview(null)
        }}
      />

      {flash && (
        <p className="review__flash" role="status">
          {flash}
        </p>
      )}

      {error && data.submissions.length === 0 ? (
        <Card className="review__empty">
          <p>{error}</p>
          <Button kind="secondary" size="sm" onClick={reload}>
            Повторить
          </Button>
        </Card>
      ) : loading && data.submissions.length === 0 ? (
        <Card className="review__empty">
          <span role="status">Загружаем работы…</span>
        </Card>
      ) : list.length === 0 ? (
        <Card className="review__empty">
          {tab === 'review' ? 'Все работы проверены — новых нет.' : 'В этом разделе пока нет работ.'}
        </Card>
      ) : (
        <div className="review">
          <ul className="queue" aria-label="Очередь работ">
            {list.map((item) => {
              const active = item.id === selected.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={active ? 'queue__item queue__item--active' : 'queue__item'}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(item.id)
                      setPreview(null)
                    }}
                  >
                    <span className="queue__top">
                      <span className="queue__name">{shortName(item.studentName)}</span>
                      <span className="queue__when">{formatDateTime(item.sentAt)}</span>
                    </span>
                    <span className="queue__sub">
                      {item.homeworkTitle} — {item.courseTitle} — Попытка {item.n}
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
                  <Avatar name={selected.studentName} size={40} tone={selected.studentId} />
                  <div className="work__who-text">
                    <div className="work__name">
                      <Link className="person-link" to={`/teacher/students/${selected.studentId}?course=${selected.courseId}`}>
                        {selected.studentName}
                      </Link>
                    </div>
                    <div className="work__sub">
                      {selected.studentEmail}
                      {member ? ` — прогресс по курсу ${member.progress}%` : ''}
                    </div>
                  </div>
                </div>
                <Tag tone={selected.onTime ? 'flame' : 'truffle'}>
                  Попытка {selected.n} — {selected.onTime ? 'в срок' : 'после срока'}
                </Tag>
              </div>
              <h2 className="work__title">{selected.homeworkTitle}</h2>
              <div className="work__meta">
                {selected.courseTitle}
                {detail?.item ? ` — ${detail.item.moduleTitle}` : ''} — сдано {formatDateTime(selected.sentAt)}
                {detail?.item?.due ? `, срок — ${formatDue(detail.item.due)}` : ''}
              </div>
              {(selected.files?.length ?? 0) > 0 && (
                <div className="work__files">
                  {selected.files.map((file) => {
                    const isText = TEXT_PREVIEW_EXT.has(getExtension(file.name))
                    const canInline = canOpenAttachment(file)
                    return (
                      <span key={file.id} className="work__file-row">
                        <Tag>
                          {file.name} — {formatSize(file.size)}
                        </Tag>
                        {isText ? (
                          <Button
                            kind="ghost"
                            size="sm"
                            aria-expanded={preview?.fileId === file.id}
                            onClick={() => handlePreviewText(file)}
                          >
                            {preview?.fileId === file.id ? 'Скрыть работу' : 'Открыть работу'}
                          </Button>
                        ) : (
                          canInline && (
                            <Button kind="ghost" size="sm" onClick={() => openAttachment(file)}>
                              Открыть
                            </Button>
                          )
                        )}
                        <Button kind="ghost" size="sm" onClick={() => downloadAttachment(file)}>
                          Скачать
                        </Button>
                      </span>
                    )
                  })}
                </div>
              )}
              {preview && (
                preview.loading ? (
                  <p className="work__sub" role="status">Загружаем файл…</p>
                ) : preview.error ? (
                  <p className="editor__error" role="alert">{preview.error}</p>
                ) : (
                  <pre className="work__preview">{preview.text}</pre>
                )
              )}
              {selected.studentNote && (
                <blockquote className="work__note">«{selected.studentNote}»</blockquote>
              )}
              {selected.status !== 'review' && (
                <div className="work__result">
                  <Tag tone={submissionStatusMeta[selected.status].tone}>
                    {submissionStatusMeta[selected.status].label}
                    {selected.grade !== null ? `, ${selected.grade}/${max}` : ''}
                  </Tag>
                  {selected.reviewedAt && <span className="work__sub">проверено {formatDateTime(selected.reviewedAt)}</span>}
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

            {(selected.previous?.length ?? 0) > 0 && (
              <ul className="history" aria-label="Предыдущие попытки">
                {selected.previous.map((attempt) => (
                  <li key={attempt.n}>
                    Попытка {attempt.n} — {formatDateTime(attempt.date)} —{' '}
                    <span className="history__status">
                      {submissionStatusMeta[attempt.status]?.label ?? attempt.status}
                      {attempt.grade !== null && attempt.grade !== undefined ? `, ${attempt.grade}/${max}` : ''}
                    </span>
                    {attempt.feedback ? ` — «${attempt.feedback}»` : ''}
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
