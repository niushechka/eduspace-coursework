import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useStudentData } from '../context/useStudentData'
import { courseLearningPath, setPreferredLearningCourseId } from '../utils/learning'
import Chevron from './icons/Chevron'

/** Название текущего курса в полосе плеера; при нескольких записях — выбор другого курса. */
export default function LearningCourseSwitcher({ courseId, title }) {
  const { user } = useAuth()
  const { data } = useStudentData()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuId = useId()

  const enrolled = useMemo(
    () =>
      (data.courses ?? []).filter(
        (entry) => entry.enrollment?.uiStatus === 'enrolled' && entry.course?.status !== 'blocked',
      ),
    [data.courses],
  )

  // Запоминаем курс, который сейчас открыт в «Обучении» (и при диплинке на урок/тест/ДЗ).
  useEffect(() => {
    if (courseId == null || courseId === '') return
    setPreferredLearningCourseId(user?.id, courseId)
  }, [courseId, user?.id])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (enrolled.length <= 1) {
    return <span className="player__course">{title}</span>
  }

  return (
    <div className="player__course-switch" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="player__course-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Курс: ${title}. Выбрать другой курс`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="player__course-btn-label">{title}</span>
        <span className="player__course-btn-caret" aria-hidden="true">
          <Chevron />
        </span>
      </button>

      {open && (
        <ul className="player__course-menu" id={menuId} role="listbox" aria-label="Мои курсы">
          {enrolled.map((entry) => {
            const id = entry.course.id
            const active = Number(id) === Number(courseId)
            const to = courseLearningPath(entry)
            return (
              <li key={id} role="presentation">
                <Link
                  to={to}
                  role="option"
                  aria-selected={active}
                  className={active ? 'player__course-option is-active' : 'player__course-option'}
                  onClick={(event) => {
                    if (active) event.preventDefault()
                    else setPreferredLearningCourseId(user?.id, id)
                    setOpen(false)
                  }}
                >
                  {entry.course.title}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
