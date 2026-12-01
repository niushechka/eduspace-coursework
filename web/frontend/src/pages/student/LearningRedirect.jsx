import { Navigate } from 'react-router-dom'
import { useStudentData } from '../../context/useStudentData'
import { learningTarget } from '../../utils/learning'

/** Пункт меню «Обучение»: ведёт к текущему уроку активного курса. */
export default function LearningRedirect() {
  const { data, loading } = useStudentData()
  if (loading && data.courses.length === 0) {
    return (
      <div className="route-loading" role="status">
        Загружаем курс…
      </div>
    )
  }
  const target = learningTarget(data.courses)
  return <Navigate to={target ? target.path : '/my-courses'} replace />
}
