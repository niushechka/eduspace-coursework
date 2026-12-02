import { Link, useSearchParams } from 'react-router-dom'
import Button from '../../components/Button'
import Card from '../../components/Card'
import CourseCover from '../../components/CourseCover'
import PageHeader from '../../components/PageHeader'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { pluralize } from '../../utils/format'
import { courseCounts, courseStatusMeta } from '../../utils/teacher'
import './CoursesPage.css'

/** Список курсов преподавателя — вход в конструктор. */
export default function CoursesPage() {
  const { data, loading, error, reload } = useTeacherData()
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

      {error && data.courses.length === 0 ? (
        <Card>
          <p>{error}</p>
          <Button kind="secondary" size="sm" onClick={reload}>
            Повторить
          </Button>
        </Card>
      ) : loading && data.courses.length === 0 ? (
        <Card>
          <span role="status">Загружаем ваши курсы…</span>
        </Card>
      ) : courses.length === 0 ? (
        <Card>
          {query ? 'По вашему запросу курсов не нашлось.' : 'Пока нет ни одного курса — создайте первый.'}
        </Card>
      ) : (
        <Card pad={0}>
          <ul className="course-list">
            {courses.map((course) => {
              const counts = courseCounts(data.courseDetails?.[course.id] ?? course)
              const status = courseStatusMeta[course.status] ?? courseStatusMeta.draft
              const students = course.studentsCount ?? 0
              return (
                <li key={course.id} className="course-list__item">
                  <div className="course-list__cover">
                    <CourseCover variant={course.cover} height={56} radius={0} />
                  </div>
                  <div className="course-list__text">
                    <Link to={`/teacher/courses/${course.id}`} className="course-list__title">
                      {course.title}
                    </Link>
                    <span className="course-list__sub">
                      {course.category} — {pluralize(counts.lessons, 'урок', 'урока', 'уроков')} —{' '}
                      {pluralize(counts.tests, 'тест', 'теста', 'тестов')} —{' '}
                      {pluralize(counts.homework, 'задание', 'задания', 'заданий')}
                    </span>
                  </div>
                  <div className="course-list__status">
                    <Tag tone={status.tone}>{status.label}</Tag>
                    {course.status === 'blocked' && course.unblockRequestPending && (
                      <span className="course-list__students">Заявка на разблокировку отправлена</span>
                    )}
                    <span className="course-list__students">
                      {pluralize(students, 'студент', 'студента', 'студентов')}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </TeacherLayout>
  )
}
