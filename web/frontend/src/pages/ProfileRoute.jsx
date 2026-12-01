import AdminLayout from '../components/AdminLayout'
import PageHeader from '../components/PageHeader'
import ProfileCards from '../components/ProfileCards'
import TeacherLayout from '../components/TeacherLayout'
import { useAuth } from '../context/useAuth'
import StudentProfilePage from './student/ProfilePage'
import '../components/ProfileCards.css'

/** Профиль преподавателя и администратора: личные данные и смена пароля в каркасе своего кабинета. */
function StaffProfilePage({ Layout }) {
  return (
    <Layout>
      <PageHeader title="Профиль" />
      <div className="pcards-page">
        <ProfileCards />
      </div>
    </Layout>
  )
}

/** Один адрес /profile для всех ролей: каркас выбирается по роли пользователя. */
export default function ProfileRoute() {
  const { user } = useAuth()
  if (user.role === 'teacher') return <StaffProfilePage Layout={TeacherLayout} />
  if (user.role === 'admin') return <StaffProfilePage Layout={AdminLayout} />
  return <StudentProfilePage />
}
