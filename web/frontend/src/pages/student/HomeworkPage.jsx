import { useId, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { getCourse } from '../../data/catalog'
import { getHomeworkDef } from '../../data/homework'
import { formatSize, nowLabel } from '../../utils/format'
import { getModuleOf, hwStatus, hwStatusMeta, isModuleUnlocked, itemKey, continuePath } from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'
import './HomeworkPage.css'

const legend = ['none', 'review', 'rework', 'accepted']

export default function HomeworkPage() {
  const { courseId, hwId } = useParams()
  return <HomeworkScreen key={`${courseId}/${hwId}`} courseId={courseId} hwId={hwId} />
}

function HomeworkScreen({ courseId, hwId }) {
  const { data, submitHomework } = useStudentData()
  const inputId = useId()
  const [files, setFiles] = useState([])
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [sent, setSent] = useState(false)

  const course = getCourse(courseId)
  const item = course ? getModuleOf(courseId, hwId) : null

  if (!course || !item || item.type !== 'homework') return <NotFoundPage />
  if (data.enrollments[courseId] !== 'enrolled') return <Navigate to="/my-courses" replace />

  const def = getHomeworkDef(courseId, hwId)
  const status = hwStatus(data, courseId, hwId)
  const meta = hwStatusMeta[status]
  const history = data.submissions[itemKey(courseId, hwId)] ?? []
  const locked = !isModuleUnlocked(data, courseId, item.moduleIndex)
  const accepted = status === 'accepted'

  const addFiles = (list) => {
    const problems = []
    const next = [...files]
    for (const file of Array.from(list)) {
      const ext = `.${file.name.split('.').pop().toLowerCase()}`
      if (!def.accept.includes(ext)) {
        problems.push(`«${file.name}»: допустимые форматы — ${def.accept.join(', ')}`)
      } else if (file.size > def.maxSizeMb * 1024 * 1024) {
        problems.push(`«${file.name}»: файл больше ${def.maxSizeMb} МБ`)
      } else if (!next.some((f) => f.name === file.name)) {
        next.push({ name: file.name, size: file.size })
      }
    }
    setFiles(next)
    setError(problems.join('. '))
    setSent(false)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer.files)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (files.length === 0) {
      setError('Прикрепите хотя бы один файл')
      return
    }
    submitHomework(courseId, hwId, {
      n: history.length + 1,
      sentAt: nowLabel(),
      status: 'review',
      grade: null,
      files,
      comment: comment.trim(),
      teacher: course.teacher,
      feedback: '',
    })
    setFiles([])
    setComment('')
    setError('')
    setSent(true)
  }

  const meta3 = [
    ['Срок сдачи', def.due],
    ['Максимум', `${def.max} баллов`],
    ['Формат', `${def.accept.join(' или ')}, до ${def.maxSizeMb} МБ`],
  ]

  return (
    <StudentLayout>
      <nav className="crumbs" aria-label="Навигация по разделам">
        <Link to="/homework">Домашние задания</Link> / {course.title} / {item.moduleShort}
      </nav>
      <PageHeader title={item.title} right={<Tag tone={meta.tone}>{locked ? 'Закрыто' : meta.label}</Tag>} />

      {locked ? (
        <Card>
          <p className="hw__locked">
            Задание откроется вместе с модулем «{item.moduleShort}». Сначала пройдите уроки и тесты
            предыдущих модулей.
          </p>
          <Button to={continuePath(data, courseId)}>К текущему уроку</Button>
        </Card>
      ) : (
        <div className="hw">
          <div className="hw__main">
            <dl className="hw__meta">
              {meta3.map(([label, value]) => (
                <div key={label}>
                  <dt>
                    <Eyebrow>{label}</Eyebrow>
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>

            <div className="hw__text">
              {def.description}
              {def.requirements.length > 0 && (
                <ul>
                  {def.requirements.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              )}
            </div>

            {accepted ? (
              <Card>
                <SectionTitle>Работа принята</SectionTitle>
                <p className="hw__locked">Преподаватель принял задание — повторная отправка не нужна.</p>
              </Card>
            ) : (
              <Card>
                <SectionTitle>Новая попытка</SectionTitle>
                <form onSubmit={handleSubmit} noValidate>
                  <div
                    className={dragging ? 'dropzone dropzone--on' : 'dropzone'}
                    onDragOver={(event) => {
                      event.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={handleDrop}
                  >
                    <div className="dropzone__title">Перетащите файлы сюда</div>
                    <div className="dropzone__sub">
                      или{' '}
                      <label htmlFor={inputId} className="dropzone__pick">
                        выберите на компьютере
                      </label>
                    </div>
                    <input
                      id={inputId}
                      type="file"
                      multiple
                      accept={def.accept.join(',')}
                      className="visually-hidden"
                      onChange={(event) => {
                        addFiles(event.target.files)
                        event.target.value = ''
                      }}
                    />
                  </div>

                  {error && (
                    <p className="hw__error" role="alert">
                      {error}
                    </p>
                  )}

                  {files.length > 0 && (
                    <ul className="hw__files" aria-label="Прикреплённые файлы">
                      {files.map((file) => (
                        <li key={file.name}>
                          <Tag>
                            {file.name} · {formatSize(file.size)}
                          </Tag>
                          <button
                            type="button"
                            className="hw__remove"
                            onClick={() => setFiles((prev) => prev.filter((f) => f.name !== file.name))}
                          >
                            убрать<span className="visually-hidden"> файл {file.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Field
                    multiline
                    className="hw__comment"
                    label="Комментарий для преподавателя"
                    placeholder="Что исправлено с прошлой попытки"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                  />

                  <div className="hw__submit">
                    <Button type="submit">Отправить на проверку</Button>
                    {sent && (
                      <span className="hw__sent" role="status">
                        Работа отправлена на проверку
                      </span>
                    )}
                  </div>
                </form>
              </Card>
            )}
          </div>

          <div>
            <SectionTitle>История попыток</SectionTitle>
            {history.length === 0 ? (
              <p className="hw__empty">Вы ещё не отправляли работу.</p>
            ) : (
              <ol className="timeline">
                {[...history].reverse().map((attempt, index) => {
                  const attemptMeta = hwStatusMeta[attempt.status]
                  return (
                    <li key={attempt.n} className="timeline__item">
                      <span
                        className={`timeline__dot timeline__dot--${index === 0 ? 'latest' : attempt.status}`}
                        aria-hidden="true"
                      />
                      <div className="timeline__head">
                        <span className="timeline__name">Попытка {attempt.n}</span>
                        <Tag tone={attemptMeta.tone}>{attemptMeta.label}</Tag>
                      </div>
                      <div className="timeline__date">
                        {attempt.sentAt} · оценка{' '}
                        <span className="timeline__grade">
                          {attempt.grade !== null ? `${attempt.grade} / ${def.max}` : '—'}
                        </span>
                      </div>
                      {attempt.files.length > 0 && (
                        <div className="timeline__files">
                          {attempt.files.map((file) => file.name).join(', ')}
                        </div>
                      )}
                      {attempt.comment && (
                        <div className="timeline__comment">Ваш комментарий: {attempt.comment}</div>
                      )}
                      {attempt.feedback && (
                        <div className="feedback">
                          <div className="feedback__author">
                            <Avatar name={attempt.teacher} size={32} />
                            <div>
                              <div className="feedback__name">{attempt.teacher}</div>
                              <div className="feedback__role">преподаватель</div>
                            </div>
                          </div>
                          <div className="feedback__text">{attempt.feedback}</div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}

            <Card className="hw__legend" style={{ background: 'transparent' }}>
              <Eyebrow>Статусы работы</Eyebrow>
              <div className="hw__legend-list">
                {legend.map((key) => (
                  <Tag key={key} tone={hwStatusMeta[key].tone}>
                    {hwStatusMeta[key].label}
                  </Tag>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </StudentLayout>
  )
}
