import { useCallback, useEffect, useId, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { downloadAttachment, fileToDataUrl } from '../../api/attachments'
import * as studentApi from '../../api/student'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import HomeworkMaterials from '../../components/HomeworkMaterials'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { TEXT_FIELD, describeFileFormats, formatExtensions, normalizeFormats } from '../../utils/answerFormats'
import { formatSize } from '../../utils/format'
import { continuePath, flattenModules, formatDeadline, hwStatusMeta } from '../../utils/learning'
import { formatDateTime } from '../../utils/proctoring'
import NotFoundPage from '../NotFoundPage'
import './HomeworkPage.css'

const legend = ['none', 'review', 'rework', 'accepted']

export default function HomeworkPage() {
  const { courseId, hwId } = useParams()
  return <HomeworkScreen key={`${courseId}/${hwId}`} courseId={courseId} hwId={hwId} />
}

function HomeworkScreen({ courseId, hwId }) {
  const { loadCourseDetail, reload: reloadStudent } = useStudentData()
  const inputId = useId()

  const numCourseId = /^\d+$/.test(String(courseId ?? '')) ? Number(courseId) : null
  const numHwId = /^\d+$/.test(String(hwId ?? '')) ? Number(hwId) : null
  const requestKey = numCourseId && numHwId ? `${numCourseId}:${numHwId}` : null

  const [state, setState] = useState({
    key: null,
    courseView: null,
    hwData: null,
    courseError: null,
    hwError: null,
  })

  const [files, setFiles] = useState([])
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)

  const loadAll = useCallback(async () => {
    if (!numCourseId || !numHwId) return
    const [courseRes, hwRes] = await Promise.allSettled([
      loadCourseDetail(numCourseId, { force: true }),
      studentApi.getHomework(numHwId),
    ])
    setState({
      key: `${numCourseId}:${numHwId}`,
      courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
      courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
      hwData: hwRes.status === 'fulfilled' ? hwRes.value : null,
      hwError: hwRes.status === 'rejected' ? hwRes.reason : null,
    })
  }, [numCourseId, numHwId, loadCourseDetail])

  useEffect(() => {
    if (!requestKey) return undefined
    let active = true
    Promise.allSettled([
      loadCourseDetail(numCourseId),
      studentApi.getHomework(numHwId),
    ]).then(([courseRes, hwRes]) => {
      if (!active) return
      setState({
        key: requestKey,
        courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
        courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
        hwData: hwRes.status === 'fulfilled' ? hwRes.value : null,
        hwError: hwRes.status === 'rejected' ? hwRes.reason : null,
      })
    })
    return () => {
      active = false
    }
  }, [requestKey, numCourseId, numHwId, loadCourseDetail])

  if (!requestKey) return <NotFoundPage />

  if (state.key !== requestKey) {
    return (
      <StudentLayout>
        <p role="status">Загружаем задание…</p>
      </StudentLayout>
    )
  }

  if (state.courseError?.code === 'NOT_ENROLLED') return <Navigate to="/my-courses" replace />
  if (state.courseError?.status === 404 || state.hwError?.status === 404) return <NotFoundPage />

  if (state.courseError?.code === 'COURSE_BLOCKED' || state.hwError?.code === 'COURSE_BLOCKED') {
    return (
      <StudentLayout>
        <Card>
          <p>Доступ к материалам курса временно ограничен администратором.</p>
          <Button to="/my-courses">К моим курсам</Button>
        </Card>
      </StudentLayout>
    )
  }

  if ((state.courseError || state.hwError) && state.hwError?.code !== 'MODULE_LOCKED') {
    const err = state.hwError ?? state.courseError
    return (
      <StudentLayout>
        <Card>
          <p>{err?.message ?? 'Не удалось загрузить задание.'}</p>
          <Button kind="secondary" size="sm" onClick={loadAll}>
            Повторить
          </Button>
        </Card>
      </StudentLayout>
    )
  }

  const courseView = state.courseView
  const hwData = state.hwData
  const course = courseView?.course
  const modules = courseView?.modules ?? []
  const treeItem = flattenModules(modules).find((i) => i.type === 'homework' && i.id === numHwId)

  if (!course || (!hwData && !treeItem)) return <NotFoundPage />

  const locked = state.hwError?.code === 'MODULE_LOCKED' || Boolean(treeItem?.locked)
  const homework = hwData?.homework ?? treeItem
  const status = hwData?.status ?? treeItem?.submissionStatus ?? 'none'
  const meta = hwStatusMeta[status] ?? hwStatusMeta.none
  const history = hwData?.submissions ?? []
  const materials = hwData?.materials ?? []
  const accepted = Boolean(hwData?.accepted || status === 'accepted')

  const maxSizeMb = homework.maxSizeMb ?? 10
  const maxFiles = homework.maxFiles ?? 10
  const formats = normalizeFormats(homework.answerFormats)
  const allowText = formats.includes(TEXT_FIELD)
  // расширения файловых категорий; сервер может сузить их собственным списком задания
  const acceptList = homework.accept ?? formatExtensions(formats)
  const allowFile = acceptList.length > 0
  const fileTypesText = describeFileFormats(formats, acceptList).join('; ')

  const addFiles = (list) => {
    const problems = []
    const next = [...files]
    for (const file of Array.from(list)) {
      const ext = `.${file.name.split('.').pop().toLowerCase()}`
      if (!acceptList.includes(ext)) {
        problems.push(`«${file.name}»: допустимые форматы — ${acceptList.join(', ')}`)
      } else if (file.size === 0) {
        problems.push(`«${file.name}»: файл пустой`)
      } else if (file.size > maxSizeMb * 1024 * 1024) {
        problems.push(`«${file.name}»: файл больше ${maxSizeMb} МБ`)
      } else if (next.length >= maxFiles) {
        problems.push(`Можно прикрепить не более ${maxFiles} файлов`)
        break
      } else if (!next.some((f) => f.name === file.name)) {
        next.push({ file, name: file.name, size: file.size })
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

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return
    const hasText = allowText && comment.trim().length > 0
    const hasFiles = allowFile && files.length > 0
    if (!hasText && !hasFiles) {
      setError(
        allowText && allowFile
          ? 'Прикрепите хотя бы один файл или введите текстовый ответ'
          : allowFile
            ? 'Прикрепите хотя бы один файл'
            : 'Введите текстовый ответ',
      )
      return
    }
    setSubmitting(true)
    setError('')
    setSent(false)
    try {
      const encoded = await Promise.all(
        files.map(async (item) => ({
          name: item.name,
          data: await fileToDataUrl(item.file),
        })),
      )
      await studentApi.submitHomework(numHwId, { content: comment.trim(), files: encoded })
      setFiles([])
      setComment('')
      setSent(true)
      await Promise.all([loadAll(), reloadStudent()])
    } catch (err) {
      setError(err?.fields?.files ?? err?.fields?.content ?? err?.message ?? 'Не удалось отправить работу')
    } finally {
      setSubmitting(false)
    }
  }

  const formatParts = [
    allowText && 'Ответ текстом в поле',
    allowFile && `${fileTypesText}; до ${maxSizeMb} МБ на файл`,
  ].filter(Boolean)
  const meta3 = [
    ['Срок сдачи', formatDeadline(homework.due)],
    ['Максимум', `${homework.max} баллов`],
    ['Формат ответа', formatParts.join('; ')],
  ]
  const formatHint =
    allowText && allowFile
      ? ''
      : allowFile
        ? 'Преподаватель принимает ответ только в виде файла.'
        : 'Преподаватель принимает ответ только в виде текста.'

  const requirements = homework.requirements ?? []

  return (
    <StudentLayout>
      <nav className="crumbs" aria-label="Навигация по разделам">
        <Link to="/homework">Домашние задания</Link> / {course.title} /{' '}
        {homework.moduleTitle ?? treeItem?.moduleTitle ?? ''}
      </nav>
      <PageHeader title={homework.title} right={<Tag tone={meta.tone}>{locked ? 'Закрыто' : meta.label}</Tag>} />

      {locked ? (
        <Card>
          <p className="hw__locked">
            Задание откроется вместе с модулем «{treeItem?.moduleTitle ?? 'текущего этапа'}». Сначала пройдите уроки
            и тесты предыдущих модулей.
          </p>
          <Button to={continuePath(numCourseId, courseView)}>К текущему уроку</Button>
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
              {homework.description}
              {requirements.length > 0 && (
                <ul>
                  {requirements.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              )}
            </div>

            <HomeworkMaterials homeworkId={numHwId} items={materials} />

            {accepted ? (
              <Card>
                <SectionTitle>Работа принята</SectionTitle>
                <p className="hw__locked">Преподаватель принял задание — повторная отправка не нужна.</p>
              </Card>
            ) : (
              <Card>
                <SectionTitle>Новая попытка</SectionTitle>
                <form onSubmit={handleSubmit} noValidate>
                  {formatHint && <p className="hw__empty">{formatHint}</p>}
                  {allowFile && (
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
                    <div className="dropzone__sub">Допустимые типы: {fileTypesText}</div>
                    <input
                      id={inputId}
                      type="file"
                      multiple
                      accept={acceptList.join(',')}
                      className="visually-hidden"
                      onChange={(event) => {
                        addFiles(event.target.files)
                        event.target.value = ''
                      }}
                    />
                  </div>
                  )}

                  {error && (
                    <p className="hw__error" role="alert">
                      {error}
                    </p>
                  )}

                  {allowFile && files.length > 0 && (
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

                  {allowText && (
                    <Field
                      multiline
                      className="hw__comment"
                      label={allowFile ? 'Текстовый ответ или комментарий' : 'Ваш ответ'}
                      placeholder={allowFile ? 'Что исправлено с прошлой попытки' : 'Введите ответ на задание'}
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                    />
                  )}

                  <div className="hw__submit">
                    <Button type="submit" disabled={submitting}>
                      {submitting ? 'Отправляем…' : 'Отправить на проверку'}
                    </Button>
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
                  const attemptMeta = hwStatusMeta[attempt.status] ?? hwStatusMeta.review
                  return (
                    <li key={attempt.id ?? attempt.n} className="timeline__item">
                      <span
                        className={`timeline__dot timeline__dot--${index === 0 ? 'latest' : attempt.status}`}
                        aria-hidden="true"
                      />
                      <div className="timeline__head">
                        <span className="timeline__name">Попытка {attempt.n}</span>
                        <Tag tone={attemptMeta.tone}>{attemptMeta.label}</Tag>
                      </div>
                      <div className="timeline__date">
                        {formatDateTime(attempt.sentAt)} · оценка{' '}
                        <span className="timeline__grade">
                          {attempt.grade !== null && attempt.grade !== undefined
                            ? `${attempt.grade} / ${homework.max}`
                            : '—'}
                        </span>
                      </div>
                      {attempt.files?.length > 0 && (
                        <div className="timeline__files">
                          {attempt.files.map((file, idx) => (
                            <span key={file.id ?? file.name}>
                              {idx > 0 ? ', ' : ''}
                              {file.id ? (
                                <button
                                  type="button"
                                  className="attach__btn"
                                  onClick={() => downloadAttachment(file)}
                                >
                                  {file.name}
                                </button>
                              ) : (
                                file.name
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      {attempt.comment && (
                        <div className="timeline__comment">{allowFile ? 'Ваш комментарий' : 'Ваш ответ'}: {attempt.comment}</div>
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
