import { Link, useSearchParams } from 'react-router-dom'
import Button from '../../components/Button'
import Card from '../../components/Card'
import CourseCover from '../../components/CourseCover'
import PageHeader from '../../components/PageHeader'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { courseStatusMeta } from '../../data/teacherData'
import { pluralize } from '../../utils/format'
import { courseCounts } from '../../utils/teacher'
import './CoursesPage.css'

/** Список курсов преподавателя — вход в конструктор. */
export default function CoursesPage() {
  const { data } = useTeacherData()
  const [searchParams] = useSearchParams()
  const query = (searchParams.get('q') ?? '').trim().toLowerCase()

  const courses = data.courses.filter((course) => course.title.toLowerCase().includes(query))

  return (
    <TeacherLayout>
      <PageHeader
        title="Конструктор курсов"
        sub={`Мои курсы (${data.courses.length}). Создавайте курсы, собирайте уроки, тесты и задания.`}
        right={
          <Button kind="dark" to="/teacher/courses/new">
            + Создать курс
          </Button>
        }
      />

      {courses.length === 0 ? (
        <Card>
          {query ? 'По вашему запросу курсов не нашлось.' : 'Пока нет ни одного курса — создайте первый.'}
        </Card>
      ) : (
        <Card pad={0}>
          <ul className="course-list">
            {courses.map((course) => {
              const counts = courseCounts(course)
              const status = courseStatusMeta[course.status]
              const students = (data.enrollments[course.id] ?? []).filter((m) => m.status === 'active').length
              return (
                <li key={course.id} className="course-list__item">
                  <div className="course-list__cover">
                    <CourseCover variant={course.cover} height={56} radius={6} />
                  </div>
                  <div className="course-list__text">
                    <Link to={`/teacher/courses/${course.id}`} className="course-list__title">
                      {course.title}
                    </Link>
                    <span className="course-list__sub">
                      {course.category} · {pluralize(counts.lessons, 'урок', 'урока', 'уроков')} ·{' '}
                      {pluralize(counts.tests, 'тест', 'теста', 'тестов')} ·{' '}
                      {pluralize(counts.homework, 'задание', 'задания', 'заданий')}
                    </span>
                  </div>
                  <div className="course-list__status">
                    <Tag tone={status.tone}>{status.label}</Tag>
                    <span className="course-list__students">
                      {pluralize(students, 'студент', 'студента', 'студентов')}
                    </span>
                  </div>
                  <Button kind="secondary" size="sm" to={`/teacher/courses/${course.id}`}>
                    {course.status === 'blocked' ? 'Подробнее' : 'Редактировать'}
                  </Button>
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </TeacherLayout>
  )
}
