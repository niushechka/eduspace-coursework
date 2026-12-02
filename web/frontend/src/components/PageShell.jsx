import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import StudentLayout from './StudentLayout'
import TeacherLayout from './TeacherLayout'
import { homePathFor } from '../utils/roles'

/**
 * Оболочка страниц, доступных и гостям, и студентам и преподавателям:
 * авторизованных оборачивает в кабинет, остальным показывает публичные шапку и подвал.
 * publicChrome — всегда SiteHeader (как на лендинге), без каркаса кабинета.
 */
export default function PageShell({ children, publicChrome = false }) {
  const { user } = useAuth()

  if (publicChrome) {
    return (
      <>
        <SiteHeader />
        <main className="public-main">{children}</main>
        <SiteFooter />
      </>
    )
  }

  // администратору публичные страницы кабинета не нужны — только /admin/*
  if (user?.role === 'admin') return <Navigate to={homePathFor('admin')} replace />
  if (user?.role === 'teacher') return <TeacherLayout>{children}</TeacherLayout>
  if (user) return <StudentLayout>{children}</StudentLayout>

  return (
    <>
      <SiteHeader />
      <main className="public-main">{children}</main>
      <SiteFooter />
    </>
  )
}
