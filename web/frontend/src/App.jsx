import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import ScrollToHash from './components/ScrollToHash'
import CatalogPage from './pages/student/CatalogPage'
import CertificateCheckPage from './pages/CertificateCheckPage'
import CertificatesPage from './pages/student/CertificatesPage'
import CourseDetailPage from './pages/student/CourseDetailPage'
import CourseRedirect from './pages/student/CourseRedirect'
import DashboardPage from './pages/student/DashboardPage'
import HomeworkListPage from './pages/student/HomeworkListPage'
import HomeworkPage from './pages/student/HomeworkPage'
import LandingPage from './pages/LandingPage'
import LearningRedirect from './pages/student/LearningRedirect'
import LessonPage from './pages/student/LessonPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import ProfileRoute from './pages/ProfileRoute'
import RegisterPage from './pages/RegisterPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import VerifyEmailPage from './pages/VerifyEmailPage'
import NotificationsPage from './pages/NotificationsPage'
import SearchPage from './pages/search/SearchPage'
import TeachersPage from './pages/TeachersPage'
import TestPage from './pages/student/TestPage'
import TestsPage from './pages/student/TestsPage'
import AdminCategoriesPage from './pages/admin/CategoriesPage'
import AdminCoursesPage from './pages/admin/CoursesPage'
import AdminUsersPage from './pages/admin/UsersPage'
import CourseBuilderPage from './pages/teacher/CourseBuilderPage'
import CourseCreatePage from './pages/teacher/CourseCreatePage'
import CoursesPage from './pages/teacher/CoursesPage'
import GradebookPage from './pages/teacher/GradebookPage'
import ReviewPage from './pages/teacher/ReviewPage'
import StudentPage from './pages/teacher/StudentPage'
import StudentsPage from './pages/teacher/StudentsPage'

const guard = (element) => <ProtectedRoute role="student">{element}</ProtectedRoute>
const guardTeacher = (element) => <ProtectedRoute role="teacher">{element}</ProtectedRoute>
const guardAdmin = (element) => <ProtectedRoute role="admin">{element}</ProtectedRoute>

export default function App() {
  return (
    <>
    <ScrollToHash />
    <Routes>
      {/* Публичные страницы */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      {/* Каталог, преподаватели и проверка сертификатов — публичный SiteHeader (publicChrome) */}
      <Route path="/catalog" element={<CatalogPage />} />
      <Route path="/catalog/:courseId" element={<CourseDetailPage />} />
      <Route path="/teachers" element={<TeachersPage />} />
      <Route path="/certificates" element={<CertificateCheckPage />} />

      {/* Кабинет студента (/profile общий для всех ролей — см. ниже) */}
      <Route path="/dashboard" element={guard(<DashboardPage />)} />
      <Route path="/my-courses" element={guard(<CatalogPage tab="my" />)} />
      <Route path="/learning" element={guard(<LearningRedirect />)} />
      <Route path="/courses" element={<Navigate to="/my-courses" replace />} />
      <Route path="/courses/:courseId" element={guard(<CourseRedirect />)} />
      <Route path="/courses/:courseId/lessons/:lessonId" element={guard(<LessonPage />)} />
      <Route path="/courses/:courseId/tests/:testId" element={guard(<TestPage />)} />
      <Route path="/courses/:courseId/tests/:testId/take" element={guard(<TestPage />)} />
      <Route path="/courses/:courseId/homework/:hwId" element={guard(<HomeworkPage />)} />
      <Route path="/courses/:courseId/homework/:hwId/submit" element={guard(<HomeworkPage />)} />
      <Route path="/tests" element={guard(<TestsPage />)} />
      <Route path="/homework" element={guard(<HomeworkListPage />)} />
      {/* Профиль: один адрес для всех ролей, каркас кабинета выбирается по роли */}
      <Route path="/profile" element={<ProtectedRoute><ProfileRoute /></ProtectedRoute>} />

      {/* Результаты поиска по кабинету: один адрес для всех ролей, каркас выбирается по роли */}
      <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />

      {/* Уведомления: один адрес для всех ролей, каркас кабинета выбирается по роли */}
      <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

      {/* Сертификаты студента в кабинете; /certificates — публичная проверка */}
      <Route path="/profile/certificates" element={guard(<CertificatesPage />)} />

      {/* Кабинет преподавателя */}
      <Route path="/teacher" element={<Navigate to="/teacher/courses" replace />} />
      <Route path="/teacher/courses" element={guardTeacher(<CoursesPage />)} />
      <Route path="/teacher/courses/new" element={guardTeacher(<CourseCreatePage />)} />
      <Route path="/teacher/courses/:courseId" element={guardTeacher(<CourseBuilderPage />)} />
      <Route path="/teacher/review" element={guardTeacher(<ReviewPage />)} />
      <Route path="/teacher/students" element={guardTeacher(<StudentsPage />)} />
      <Route path="/teacher/students/:studentId" element={guardTeacher(<StudentPage />)} />
      <Route path="/teacher/gradebook" element={guardTeacher(<GradebookPage />)} />

      {/* Кабинет администратора */}
      <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
      <Route path="/admin/users" element={guardAdmin(<AdminUsersPage />)} />
      <Route path="/admin/categories" element={guardAdmin(<AdminCategoriesPage />)} />
      <Route path="/admin/courses" element={guardAdmin(<AdminCoursesPage />)} />
      <Route path="/admin/moderation" element={<Navigate to="/admin/courses" replace />} />
      <Route path="/admin/*" element={<Navigate to="/admin/users" replace />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </>
  )
}
