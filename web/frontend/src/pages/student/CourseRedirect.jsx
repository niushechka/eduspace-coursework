import { Navigate, useParams } from 'react-router-dom'
import { useStudentData } from '../../context/useStudentData'
import { getCourse } from '../../data/catalog'
import { continuePath } from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'

/** /courses/:courseId — открывает курс на текущем уроке. */
export default function CourseRedirect() {
  const { courseId } = useParams()
  const { data } = useStudentData()
  const course = getCourse(courseId)

  if (!course) return <NotFoundPage />
  if (data.enrollments[courseId] !== 'enrolled') return <Navigate to="/my-courses" replace />
  return <Navigate to={continuePath(data, courseId)} replace />
}
