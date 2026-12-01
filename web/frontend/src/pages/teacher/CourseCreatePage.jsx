import { Link, useNavigate } from 'react-router-dom'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import CourseInfoForm from './CourseInfoForm'
import './CoursesPage.css'

export default function CourseCreatePage() {
  const navigate = useNavigate()
  const { createCourse } = useTeacherData()

  const handleSubmit = (values) => {
    // TODO: POST /courses, когда появится бэкенд
    const id = createCourse(values)
    navigate(`/teacher/courses/${id}`)
  }

  return (
    <TeacherLayout>
      <div className="crumbs">
        <Link to="/teacher/courses">Мои курсы</Link> / Новый курс
      </div>
      <PageHeader
        title="Новый курс"
        sub="Сначала основные сведения. Модули, уроки, тесты и задания добавите на следующем шаге."
      />
      <Card pad={24} className="create-card">
        <CourseInfoForm
          initial={{ title: '', category: 'Дизайн', description: '' }}
          submitLabel="Создать курс"
          onSubmit={handleSubmit}
          onCancel={() => navigate('/teacher/courses')}
        />
      </Card>
    </TeacherLayout>
  )
}
