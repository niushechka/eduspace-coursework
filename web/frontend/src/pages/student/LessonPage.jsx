import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import * as studentApi from '../../api/student'
import Button from '../../components/Button'
import Eyebrow from '../../components/Eyebrow'
import ProgressBar from '../../components/ProgressBar'
import { useStudentData } from '../../context/useStudentData'
import { continuePath, flattenModules, itemPath } from '../../utils/learning'
import SiteFooter from '../../components/SiteFooter'
import StudentLayout from '../../components/StudentLayout'
import NotFoundPage from '../NotFoundPage'
import CourseTree from './CourseTree'
import LessonDoneStatus from './LessonDoneStatus'
import LessonVideo from './LessonVideo'
import './LessonPage.css'

/** Шапка кабинета и подвал сайта вокруг плеера урока; плеер занимает всё свободное место между ними. */
function PlayerShell({ children }) {
  return (
    <StudentLayout bare>
      <div className="player">{children}</div>
      <SiteFooter />
    </StudentLayout>
  )
}

/** Подсветка простого кода: комментарии приглушены, print — акцентом. */
function CodeLine({ line }) {
  const [code, ...comment] = line.split('#')
  const parts = code.split(/(print)/)
  return (
    <div>
      {parts.map((part, index) =>
        part === 'print' ? (
          <span key={index} className="code__kw">
            {part}
          </span>
        ) : (
          part
        ),
      )}
      {comment.length > 0 && <span className="code__comment">#{comment.join('#')}</span>}
    </div>
  )
}

/** Разбивает текст урока на абзацы и блоки кода ```...```. */
function parseLessonBlocks(content = '') {
  const raw = String(content).trim()
  if (!raw) return []
  return raw.split(/\n{2,}/).map((block, index) => {
    const trimmed = block.trim()
    if (trimmed.startsWith('```') && trimmed.endsWith('```') && trimmed.length >= 6) {
      const inner = trimmed.slice(3, -3).replace(/^\n+|\n+$/g, '')
      return { kind: 'code', key: `code-${index}`, lines: inner.split('\n') }
    }
    return { kind: 'text', key: `text-${index}`, text: trimmed }
  })
}

export default function LessonPage() {
  const { courseId, lessonId } = useParams()
  const { loadCourseDetail, markLessonDone, unmarkLessonDone } = useStudentData()

  const numCourseId = /^\d+$/.test(String(courseId ?? '')) ? Number(courseId) : null
  const numLessonId = /^\d+$/.test(String(lessonId ?? '')) ? Number(lessonId) : null
  const requestKey = numCourseId && numLessonId ? `${numCourseId}:${numLessonId}` : null

  const [state, setState] = useState({
    key: null,
    courseView: null,
    lessonData: null,
    lessonError: null,
    courseError: null,
  })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState({ key: null, text: '' })

  const markRef = useRef(null)
  const undoRef = useRef(null)
  const focusNext = useRef(null)

  const loadAll = useCallback(
    async ({ forceCourse = true } = {}) => {
      if (!numCourseId || !numLessonId) return
      const [courseRes, lessonRes] = await Promise.allSettled([
        loadCourseDetail(numCourseId, { force: forceCourse }),
        studentApi.getLesson(numLessonId),
      ])
      setState({
        key: `${numCourseId}:${numLessonId}`,
        courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
        courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
        lessonData: lessonRes.status === 'fulfilled' ? lessonRes.value : null,
        lessonError: lessonRes.status === 'rejected' ? lessonRes.reason : null,
      })
    },
    [numCourseId, numLessonId, loadCourseDetail],
  )

  useEffect(() => {
    if (!requestKey) return undefined
    let active = true
    Promise.allSettled([
      loadCourseDetail(numCourseId),
      studentApi.getLesson(numLessonId),
    ]).then(([courseRes, lessonRes]) => {
      if (!active) return
      setState({
        key: requestKey,
        courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
        courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
        lessonData: lessonRes.status === 'fulfilled' ? lessonRes.value : null,
        lessonError: lessonRes.status === 'rejected' ? lessonRes.reason : null,
      })
    })
    return () => {
      active = false
    }
  }, [requestKey, numCourseId, numLessonId, loadCourseDetail])

  const doneFlag = state.key === requestKey ? Boolean(state.lessonData?.lesson?.done) : false
  useEffect(() => {
    if (focusNext.current === 'undo' && doneFlag) undoRef.current?.focus()
    if (focusNext.current === 'mark' && !doneFlag) markRef.current?.focus()
    focusNext.current = null
  }, [doneFlag])

  if (!requestKey) return <NotFoundPage />

  const ready = state.key === requestKey
  if (!ready) {
    return (
      <div className="route-loading" role="status">
        Загружаем урок…
      </div>
    )
  }

  if (state.courseError?.code === 'NOT_ENROLLED') return <Navigate to="/my-courses" replace />
  if (state.courseError?.status === 404 || state.lessonError?.status === 404) return <NotFoundPage />

  if (state.courseError?.code === 'COURSE_BLOCKED' || state.lessonError?.code === 'COURSE_BLOCKED') {
    return (
      <PlayerShell>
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
      </PlayerShell>
    )
  }

  if ((state.courseError || state.lessonError) && state.lessonError?.code !== 'MODULE_LOCKED') {
    const err = state.lessonError ?? state.courseError
    return (
      <PlayerShell>
        <main className="player__main">
          <div className="lesson-locked">
            <h1 className="lesson__title">Не удалось загрузить урок</h1>
            <p className="lesson-locked__text">{err?.message ?? 'Попробуйте обновить страницу.'}</p>
            <Button kind="secondary" onClick={() => loadAll({ forceCourse: true })}>
              Повторить
            </Button>
          </div>
        </main>
      </PlayerShell>
    )
  }

  const courseView = state.courseView
  const lessonData = state.lessonData
  const course = lessonData?.course ?? courseView?.course
  const modules = courseView?.modules ?? []
  const flat = flattenModules(modules)
  const treeItem = flat.find((item) => item.type === 'lesson' && item.id === numLessonId)
  if (!course || (!lessonData && !treeItem)) return <NotFoundPage />

  const progress = lessonData?.progress ?? courseView?.progress ?? { done: 0, total: 0, percent: 0 }
  const isLocked = state.lessonError?.code === 'MODULE_LOCKED'
  const lesson = lessonData?.lesson
  const prev = lessonData?.prev ?? null
  const next = lessonData?.next ?? null
  const nextTreeItem = next ? flat.find((i) => i.type === next.type && i.id === next.id) : null
  const nextLocked = Boolean(nextTreeItem?.locked || nextTreeItem?.status === 'locked')

  const announce = notice.key === requestKey ? notice.text : ''
  const setAnnounce = (text) => setNotice({ key: requestKey, text })

  const mark = async () => {
    if (busy) return
    setBusy(true)
    setActionError('')
    focusNext.current = 'undo'
    try {
      const res = await markLessonDone(numLessonId)
      setAnnounce(
        res?.certificate
          ? `Урок отмечен пройденным. Курс завершён, выдан сертификат № ${res.certificate}`
          : 'Урок отмечен пройденным',
      )
      await loadAll({ forceCourse: false })
    } catch (err) {
      focusNext.current = null
      setActionError(err instanceof Error ? err.message : 'Не удалось сохранить прогресс')
    } finally {
      setBusy(false)
    }
  }

  const unmark = async () => {
    if (busy) return
    setBusy(true)
    setActionError('')
    focusNext.current = 'mark'
    try {
      await unmarkLessonDone(numLessonId)
      setAnnounce('Отметка «пройден» снята, прогресс курса пересчитан')
      await loadAll({ forceCourse: false })
    } catch (err) {
      focusNext.current = null
      setActionError(err instanceof Error ? err.message : 'Нельзя отменить отметку')
    } finally {
      setBusy(false)
    }
  }

  const blocks = lesson ? parseLessonBlocks(lesson.content) : []

  return (
    <PlayerShell>
      <header className="player__bar">
        <span className="player__course">{course.title}</span>
        <div className="player__progress">
          <Eyebrow color="var(--footer-text)">
            {progress.done} из {progress.total}
          </Eyebrow>
          <ProgressBar value={progress.percent} dark height={8} label={`Прогресс по курсу «${course.title}»`} />
          <Eyebrow color="var(--pal)">{progress.percent}%</Eyebrow>
        </div>
      </header>

      <div className="player__body">
        <aside className="player__aside">
          <CourseTree courseId={numCourseId} modules={modules} activeKey={`lesson:${numLessonId}`} />
        </aside>

        <main className="player__main">
          {isLocked ? (
            <div className="lesson-locked">
              <Eyebrow>{treeItem?.moduleTitle ?? 'Модуль'}</Eyebrow>
              <h1 className="lesson__title">Урок пока закрыт</h1>
              <p className="lesson-locked__text">
                Модули открываются по порядку: сначала пройдите все уроки и тесты предыдущего модуля.
              </p>
              <Button to={continuePath(numCourseId, courseView)}>Перейти к текущему уроку</Button>
            </div>
          ) : (
            <Fragment key={requestKey}>
              <Eyebrow>
                {lesson.moduleTitle} · {lesson.minutes} минут
              </Eyebrow>
              <h1 className="lesson__title">{lesson.title}</h1>

              <LessonVideo key={requestKey} duration={(lesson.minutes || 10) * 60} title={lesson.title} />

              {blocks.length > 0 && (
                <div className="lesson__text">
                  {blocks.map((block) =>
                    block.kind === 'code' ? (
                      <pre key={block.key} className="code" aria-label="Пример кода">
                        <code>
                          {block.lines.map((line, i) => (
                            <CodeLine key={`${block.key}-${i}`} line={line} />
                          ))}
                        </code>
                      </pre>
                    ) : (
                      <p key={block.key}>{block.text}</p>
                    ),
                  )}
                </div>
              )}

              {actionError && (
                <p className="notice notice--danger" role="alert">
                  {actionError}
                </p>
              )}

              {lesson.done && (
                <LessonDoneStatus
                  key={numLessonId}
                  canUndo={lesson.canUndo}
                  onUndo={unmark}
                  undoRef={undoRef}
                />
              )}

              <div className="lesson__nav">
                {prev ? (
                  <Button kind="secondary" to={itemPath(numCourseId, prev)}>
                    ← {prev.title}
                  </Button>
                ) : (
                  <span />
                )}

                <div className="lesson__next">
                  {!lesson.done ? (
                    <Button
                      ref={markRef}
                      onClick={mark}
                      disabled={busy}
                      aria-label="Отметить урок пройденным"
                    >
                      {busy ? 'Сохраняем…' : 'Отметить пройденным'}
                    </Button>
                  ) : next && !nextLocked ? (
                    <Button kind="dark" to={itemPath(numCourseId, next)}>
                      Далее: {next.title} →
                    </Button>
                  ) : next ? (
                    <span className="lesson__hint">
                      Следующий модуль откроется после уроков и тестов текущего модуля
                    </span>
                  ) : (
                    <Button kind="dark" to="/my-courses">
                      К моим курсам
                    </Button>
                  )}
                </div>
              </div>
              <div className="visually-hidden" role="status" aria-live="polite">
                {announce}
              </div>
            </Fragment>
          )}
        </main>
      </div>
    </PlayerShell>
  )
}
