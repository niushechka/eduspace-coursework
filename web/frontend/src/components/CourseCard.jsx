import { Link } from 'react-router-dom'
import { pluralize } from '../utils/format'
import './CourseCard.css'

/**
 * Карточка курса. Обложка — плоский блок из палитры (вариант задаётся course.cover 0–5).
 * `to` / `titleTo` — ссылка на страницу курса (кликабельны обложка и заголовок).
 * `footer` — произвольное содержимое нижней части (счётчик, кнопка записи).
 */
export default function CourseCard({ course, footer, titleTo, to }) {
  const href = to ?? titleTo

  const cover = (
    <div className={`course-card__cover course-card__cover--${course.cover % 6}`}>
      <span>{course.coverLabel}</span>
    </div>
  )

  const title = <h3 className="course-card__title">{course.title}</h3>

  return (
    <article className="course-card">
      {href ? (
        <Link className="course-card__hit" to={href}>
          {cover}
          <div className="course-card__body course-card__body--hit">
            {title}
            <div className="course-card__teacher">{course.teacher}</div>
            <div className="course-card__meta">
              {pluralize(course.lessons, 'урок', 'урока', 'уроков')} — {course.hours} ч — {course.level}
            </div>
          </div>
        </Link>
      ) : (
        <>
          {cover}
          <div className="course-card__body">
            {title}
            <div className="course-card__teacher">{course.teacher}</div>
            <div className="course-card__meta">
              {pluralize(course.lessons, 'урок', 'урока', 'уроков')} — {course.hours} ч — {course.level}
            </div>
          </div>
        </>
      )}
      {footer && <div className="course-card__footer">{footer}</div>}
    </article>
  )
}
