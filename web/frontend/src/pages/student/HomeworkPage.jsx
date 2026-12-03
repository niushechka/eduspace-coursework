import { useCallback, useEffect, useId, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { downloadAttachment, fileToDataUrl } from '../../api/attachments'
import * as studentApi from '../../api/student'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import HomeworkMaterials from '../../components/HomeworkMaterials'
import LearningCourseSwitcher from '../../components/LearningCourseSwitcher'
import LearningShell from '../../components/LearningShell'
import PageHeader from '../../components/PageHeader'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { TEXT_FIELD, describeFileFormats, formatExtensions, normalizeFormats } from '../../utils/answerFormats'
import { formatDateTime, formatSize } from '../../utils/format'
import {
  continuePath,
  flattenModules,
  formatDeadline,
  hwStatusMeta,
  itemExecutePath,
  itemPath,
} from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'
import CourseTree from './CourseTree'
import './HomeworkPage.css'

export default function HomeworkPage() {
  const { courseId, hwId } = useParams()
  const { pathname } = useLocation()
  const execute = /\/submit\/?$/.test(pathname)
  return (
    <HomeworkScreen
      key={`${courseId}/${hwId}/${execute ? 'submit' : 'preview'}`}
      courseId={courseId}
      hwId={hwId}
      execute={execute}
    />
  )
}

function HomeworkScreen({ courseId, hwId, execute }) {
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
    if (!execute) {
      return (
        <div className="route-loading" role="status">
          Загружаем задание…
        </div>
      )
    }
    return (
      <StudentLayout>
        <p role="status">Загружаем задание…</p>
      </StudentLayout>
    )
  }

  if (state.courseError?.code === 'NOT_ENROLLED') return <Navigate to="/my-courses" replace />
  if (state.courseError?.status === 404 || state.hwError?.status === 404) return <NotFoundPage />

  if (state.courseError?.code === 'COURSE_BLOCKED' || state.hwError?.code === 'COURSE_BLOCKED') {
    if (!execute) {
      return (
        <LearningShell>
          <header className="player__bar">
            <Link to="/my-courses" className="player__back">
              ← К курсам
            </Link>
          </header>
          <main className="player__main">
            <div className="lesson-locked">
              <h1 className="lesson__title">Курс заблокирован</h1>
              <p className="lesson-locked__text">Доступ к материалам курса временно ограничен администратором.</p>
              <Button to="/my-courses">К моим курсам</Button>
            </div>
          </main>
        </LearningShell>
      )
    }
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
    if (!execute) {
      return (
        <LearningShell>
          <main className="player__main">
            <div className="lesson-locked">
              <h1 className="lesson__title">Не удалось загрузить задание</h1>
              <p className="lesson-locked__text">{err?.message ?? 'Попробуйте обновить страницу.'}</p>
              <Button kind="secondary" onClick={loadAll}>
                Повторить
              </Button>
            </div>
          </main>
        </LearningShell>
      )
    }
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
  const flat = flattenModules(modules)
  const itemIndex = flat.findIndex((i) => i.type === 'homework' && i.id === numHwId)
  const treeItem = itemIndex >= 0 ? flat[itemIndex] : null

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

  const progress = courseView?.progress ?? { done: 0, total: 0, percent: 0 }
  const prev = itemIndex > 0 ? flat[itemIndex - 1] : null
  const nextItem = itemIndex >= 0 ? flat[itemIndex + 1] ?? null : null
  const nextLocked = Boolean(nextItem?.locked || nextItem?.status === 'locked')
  const executePath = itemExecutePath(numCourseId, { type: 'homework', id: numHwId })
  const requirements = homework.requirements ?? []
  const formatParts = [
    allowText && 'Ответ текстом в поле',
    allowFile && `${fileTypesText}; до ${maxSizeMb} МБ на файл`,
  ].filter(Boolean)

  if (!execute) {
    const previewMeta = [
      { label: 'Срок сдачи', value: formatDeadline(homework.due) },
      { label: 'Максимум', value: `${homework.max} баллов` },
      { label: 'Формат ответа', value: formatParts.join('; ') || '—' },
      { label: 'Статус', value: locked ? 'Закрыто' : meta.label },
    ]

    const cta = locked ? (
      <p className="learning-note">
        Задание откроется вместе с модулем. Сначала пройдите уроки и тесты предыдущих модулей.
      </p>
    ) : accepted ? (
      <>
        <p className="learning-note">Преподаватель принял задание — повторная отправка не нужна.</p>
        <Button kind="secondary" to={executePath}>
          Посмотреть отправку
        </Button>
      </>
    ) : (
      <Button to={executePath}>Перейти к выполнению задания</Button>
    )

    return (
      <LearningShell>
        <header className="player__bar">
          <LearningCourseSwitcher courseId={numCourseId} title={course.title} />
          <div className="player__progress">
            <Eyebrow color="var(--footer-text)">
              {progress.done} из {progress.total}
            </Eyebrow>
            <ProgressBar
              value={progress.percent}
              dark
              height={8}
              label={`Прогресс по курсу «${course.title}»`}
            />
            <Eyebrow color="var(--pal)">{progress.percent}%</Eyebrow>
          </div>
        </header>

        <div className="player__body">
          <aside className="player__aside">
            <CourseTree courseId={numCourseId} modules={modules} activeKey={`homework:${numHwId}`} />
          </aside>

          <main className="player__main">
            {locked ? (
              <div className="lesson-locked">
                <Eyebrow>{treeItem?.moduleTitle ?? 'Модуль'}</Eyebrow>
                <h1 className="lesson__title">Задание пока закрыто</h1>
                <p className="lesson-locked__text">
                  Модули открываются по порядку: сначала пройдите все уроки и тесты предыдущего модуля.
                </p>
                <Button to={continuePath(numCourseId, courseView)}>Перейти к текущему уроку</Button>
              </div>
            ) : (
              <>
                <Eyebrow>
                  {homework.moduleTitle ?? treeItem?.moduleTitle ?? 'Модуль'} — Домашнее задание
                </Eyebrow>
                <h1 className="lesson__title">{homework.title}</h1>

                <dl className="learning-meta">
                  {previewMeta.map((item) => (
                    <div key={item.label} className="learning-meta__item">
                      <dt>
                        <Eyebrow>{item.label}</Eyebrow>
                      </dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="lesson__text">
                  {homework.description ? <p>{homework.description}</p> : null}
                  {requirements.length > 0 && (
                    <ul>
                      {requirements.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <HomeworkMaterials homeworkId={numHwId} items={materials} />

                <div className="learning-cta">{cta}</div>

                <div className="lesson__nav">
                  {prev ? (
                    <Button kind="secondary" to={itemPath(numCourseId, prev)}>
                      ← {prev.title}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="lesson__next">
                    {nextItem && !nextLocked ? (
                      <Button kind="dark" to={itemPath(numCourseId, nextItem)}>
                        Далее: {nextItem.title} →
                      </Button>
                    ) : nextItem ? (
                      <span className="lesson__hint">
                        Следующий модуль откроется после уроков и тестов текущего модуля
                      </span>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
      </LearningShell>
    )
  }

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
    const text = comment.trim()
    if (text.length > 5000) {
      setError('Текстовый ответ — не больше 5000 символов')
      return
    }
    const hasText = allowText && text.length > 0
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

  return (
    <StudentLayout>
      <nav className="crumbs" aria-label="Навигация по разделам">
        <Link to={itemPath(numCourseId, { type: 'homework', id: numHwId })}>К описанию</Link>
        {' / '}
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
                            {file.name} — {formatSize(file.size)}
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
                      maxLength={5000}
                      value={comment}
                      onChange={(event) => {
                        setComment(event.target.value)
                        setError('')
                        setSent(false)
                      }}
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
                        {formatDateTime(attempt.sentAt)} — оценка{' '}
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
          </div>
        </div>
      )}
    </StudentLayout>
  )
}
