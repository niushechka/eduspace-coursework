import { Link, Navigate, useParams } from 'react-router-dom'
import Button from '../../components/Button'
import Eyebrow from '../../components/Eyebrow'
import ProgressBar from '../../components/ProgressBar'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { getCourse } from '../../data/catalog'
import { getLessonContent } from '../../data/lessons'
import { courseProgress, getModuleOf, itemPath, itemStatus, neighbours, continuePath } from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'
import CourseTree from './CourseTree'
import LessonVideo from './LessonVideo'
import './LessonPage.css'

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

export default function LessonPage() {
  const { courseId, lessonId } = useParams()
  const { data, markLessonDone } = useStudentData()
  const course = getCourse(courseId)
  const item = course ? getModuleOf(courseId, lessonId) : null

  if (!course || !item || item.type !== 'lesson') return <NotFoundPage />
  if (data.enrollments[courseId] !== 'enrolled') return <Navigate to="/my-courses" replace />

  const status = itemStatus(data, courseId, item)
  const progress = courseProgress(data, courseId)
  const { prev, next } = neighbours(courseId, lessonId)
  const done = status === 'done'
  const nextStatus = next ? itemStatus(data, courseId, next) : null
  const content = getLessonContent(courseId, item)

  return (
    <div className="player">
      <header className="player__bar">
        <Link to="/dashboard" className="player__back">
          ← В кабинет
        </Link>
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
          <CourseTree slug={courseId} data={data} activeId={lessonId} />
        </aside>

        <main className="player__main">
          {status === 'locked' ? (
            <div className="lesson-locked">
              <Eyebrow>{item.moduleTitle}</Eyebrow>
              <h1 className="lesson__title">Урок пока закрыт</h1>
              <p className="lesson-locked__text">
                Модули открываются по порядку: сначала пройдите все уроки и тесты предыдущего модуля.
              </p>
              <Button to={continuePath(data, courseId)}>Перейти к текущему уроку</Button>
            </div>
          ) : (
            <>
              <Eyebrow>
                Модуль {item.moduleNo} · Урок {item.lessonNo} · {item.minutes} минут
              </Eyebrow>
              <h1 className="lesson__title">{item.title}</h1>

              <LessonVideo key={lessonId} duration={content.videoSeconds} title={item.title} />

              <div className="lesson__text">
                {content.paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
                {content.code && (
                  <pre className="code" aria-label="Пример кода">
                    <code>
                      {content.code.map((line) => (
                        <CodeLine key={line} line={line} />
                      ))}
                    </code>
                  </pre>
                )}
                {content.after && <p>{content.after}</p>}
              </div>

              <ul className="lesson__files" aria-label="Материалы урока">
                {content.files.map((file) => (
                  <li key={file}>
                    <Tag>{file}</Tag>
                  </li>
                ))}
              </ul>

              <div className="lesson__nav">
                {prev ? (
                  <Button kind="secondary" to={itemPath(courseId, prev)}>
                    ← {prev.title}
                  </Button>
                ) : (
                  <span />
                )}

                <div className="lesson__next">
                  {!done ? (
                    <Button onClick={() => markLessonDone(courseId, lessonId)}>Отметить пройденным</Button>
                  ) : next && nextStatus !== 'locked' ? (
                    <Button kind="dark" to={itemPath(courseId, next)}>
                      Далее: {next.title} →
                    </Button>
                  ) : next ? (
                    <span className="lesson__hint">
                      Модуль {next.moduleNo} откроется после уроков и тестов текущего модуля
                    </span>
                  ) : (
                    <Button kind="dark" to="/my-courses">
                      К моим курсам
                    </Button>
                  )}
                </div>
              </div>
              <div className="visually-hidden" role="status" aria-live="polite">
                {done ? 'Урок отмечен пройденным' : ''}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
