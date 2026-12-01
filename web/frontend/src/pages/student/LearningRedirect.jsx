import { Navigate } from 'react-router-dom'
import { useStudentData } from '../../context/useStudentData'
import { learningTarget } from '../../utils/learning'

/** Пункт меню «Обучение»: ведёт к текущему уроку активного курса. */
export default function LearningRedirect() {
  const { data } = useStudentData()
  const target = learningTarget(data)
  return <Navigate to={target ? target.path : '/my-courses'} replace />
}
