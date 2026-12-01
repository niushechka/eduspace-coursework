import PageHeader from '../../components/PageHeader'
import ProfileCards from '../../components/ProfileCards'
import StudentLayout from '../../components/StudentLayout'
import { useAuth } from '../../context/useAuth'
import './ProfilePage.css'

export default function ProfilePage() {
  const { user } = useAuth()

  return (
    <StudentLayout>
      <PageHeader title="Профиль" />

      <div className="profile">
        <div className="profile__col">
          <ProfileCards caption={`Студент · ${user.since}`} />
        </div>
      </div>
    </StudentLayout>
  )
}
