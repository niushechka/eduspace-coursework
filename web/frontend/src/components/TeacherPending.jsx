import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import AuthLayout from './AuthLayout'
import Button from './Button'
import './teacher/teacher.css'

/** Экран для преподавателя, которого ещё не одобрил администратор: в кабинет не пускаем. */
export default function TeacherPending() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <AuthLayout>
      <div className="auth-form">
        <h1 className="auth-form__title">Заявка на рассмотрении</h1>
        <div className="notice" role="status">
          <span className="notice__title">Ваша учётная запись ожидает проверки администратором</span>
          <span>
            {user.firstName}, доступ к кабинету преподавателя откроется после одобрения заявки. Загляните позже
            и войдите снова.
          </span>
        </div>
        <Button kind="dark" full onClick={handleLogout}>
          Выйти
        </Button>
        <div className="auth-form__switch">
          <Button kind="ghost" size="sm" to="/catalog">
            Посмотреть каталог курсов
          </Button>
        </div>
      </div>
    </AuthLayout>
  )
}
