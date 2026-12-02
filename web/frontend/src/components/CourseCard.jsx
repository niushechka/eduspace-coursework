import { Link } from 'react-router-dom'
import { pluralize } from '../utils/format'
import './CourseCard.css'

/**
 * Карточка курса. Обложка — плоский блок из палитры (вариант задаётся course.cover 0–5).
 * `footer` — произвольное содержимое нижней части (счётчик, кнопка).
 */
export default function CourseCard({ course, footer, titleTo }) {
  return (
    <article className="course-card">
      <div className={`course-card__cover course-card__cover--${course.cover % 6}`}>
        <span>{course.coverLabel}</span>
      </div>
      <div className="course-card__body">
        <h3 className="course-card__title">
          {titleTo ? (
            <Link className="course-card__link" to={titleTo}>
              {course.title}
            </Link>
          ) : (
            course.title
          )}
        </h3>
        <div className="course-card__teacher">{course.teacher}</div>
        <div className="course-card__meta">
          {pluralize(course.lessons, 'урок', 'урока', 'уроков')} — {course.hours} ч — {course.level}
        </div>
        {footer && <div className="course-card__footer">{footer}</div>}
      </div>
    </article>
  )
}
