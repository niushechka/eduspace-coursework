import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { homePathFor } from '../utils/roles'
import Button from './Button'
import ConfirmDialog from './ConfirmDialog'

const TEACHER_REGISTER = '/register?role=teacher'

/**
 * CTA «стать преподавателем»:
 * - гость → сразу регистрация с role=teacher;
 * - преподаватель → кабинет (без повторной регистрации);
 * - студент / админ → подтверждение выхода и переход к регистрации преподавателя.
 */
export default function TeacherRegisterCta({ kind = 'secondary', children, ...rest }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const goRegister = () => navigate(TEACHER_REGISTER)

  const handleClick = () => {
    if (!user) {
      goRegister()
      return
    }
    if (user.role === 'teacher') {
      navigate(homePathFor('teacher'))
      return
    }
    // student | admin
    setOpen(true)
  }

  const handleCancel = () => {
    if (busy) return
    setOpen(false)
  }

  const handleConfirm = async () => {
    if (busy) return
    setBusy(true)
    try {
      await logout()
      setOpen(false)
      goRegister()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button kind={kind} type="button" onClick={handleClick} {...rest}>
        {children}
      </Button>
      {open && (
        <ConfirmDialog
          title="Сменить аккаунт?"
          message="Вы уверены, что хотите выйти и зарегистрироваться как преподаватель?"
          cancelLabel="Отмена"
          confirmLabel="Выйти и продолжить"
          confirmKind="dark"
          busy={busy}
          busyLabel="Выходим…"
          onCancel={handleCancel}
          onConfirm={handleConfirm}
        />
      )}
    </>
  )
}
