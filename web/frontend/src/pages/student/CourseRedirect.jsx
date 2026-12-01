import { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { useCatalog } from '../../api/useCatalog'
import { useStudentData } from '../../context/useStudentData'
import { continuePath } from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'

/** /courses/:courseId — открывает курс на текущем уроке (поддерживает и числовой id, и legacy slug). */
export default function CourseRedirect() {
  const { courseId } = useParams()
  const { data, loading: studentLoading, loadCourseDetail } = useStudentData()
  const { courses: catalogCourses, loading: catalogLoading } = useCatalog()

  const numericId = /^\d+$/.test(String(courseId ?? '')) ? Number(courseId) : null
  const enrollmentStatus = numericId ? data.enrollments?.[numericId]?.uiStatus ?? null : null
  const [detailState, setDetailState] = useState({ id: null, detail: null, errorCode: '' })

  useEffect(() => {
    if (!numericId || studentLoading) return undefined
    if (enrollmentStatus !== 'enrolled') return undefined
    let active = true
    loadCourseDetail(numericId)
      .then((detail) => {
        if (active) setDetailState({ id: numericId, detail, errorCode: '' })
      })
      .catch((error) => {
        if (active) setDetailState({ id: numericId, detail: null, errorCode: error?.code ?? 'ERROR' })
      })
    return () => {
      active = false
    }
  }, [numericId, studentLoading, enrollmentStatus, loadCourseDetail])

  // Если передали строковый slug (например, из старого уведомления), ищем id курса
  if (!numericId) {
    if (studentLoading || catalogLoading) {
      return (
        <div className="route-loading" role="status">
          Загружаем курс…
        </div>
      )
    }
    const byStudent = (data.courses ?? []).find((entry) => entry.course?.slug === courseId)?.course
    const byCatalog = catalogCourses.find((c) => c.slug === courseId)
    const target = byStudent ?? byCatalog
    if (!target) return <NotFoundPage />
    return <Navigate to={`/courses/${target.id}`} replace />
  }

  if (studentLoading) {
    return (
      <div className="route-loading" role="status">
        Загружаем курс…
      </div>
    )
  }

  const enrollment = data.enrollments?.[numericId]
  if (!enrollment || enrollment.uiStatus !== 'enrolled') {
    const exists = catalogCourses.some((c) => c.id === numericId)
    if (!exists && !catalogLoading && !enrollment) return <NotFoundPage />
    return <Navigate to="/my-courses" replace />
  }

  if (detailState.id !== numericId) {
    return (
      <div className="route-loading" role="status">
        Открываем курс…
      </div>
    )
  }

  if (detailState.errorCode === 'NOT_FOUND') return <NotFoundPage />
  if (!detailState.detail) return <Navigate to="/my-courses" replace />

  return <Navigate to={continuePath(numericId, detailState.detail)} replace />
}
