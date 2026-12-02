import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useStudentData } from '../../context/useStudentData'
import {
  clearPreferredLearningCourseId,
  getPreferredLearningCourseId,
  learningTarget,
} from '../../utils/learning'

/** Пункт меню «Обучение»: ведёт к текущему уроку выбранного / активного курса. */
export default function LearningRedirect() {
  const { user } = useAuth()
  const { data, loading } = useStudentData()
  if (loading && data.courses.length === 0) {
    return (
      <div className="route-loading" role="status">
        Загружаем курс…
      </div>
    )
  }

  const preferredId = getPreferredLearningCourseId(user?.id)
  const target = learningTarget(data.courses, preferredId)
  if (preferredId != null && (!target || !target.preferredValid)) {
    clearPreferredLearningCourseId(user?.id)
  }

  return <Navigate to={target ? target.path : '/my-courses'} replace />
}
