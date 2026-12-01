import { useContext } from 'react'
import { TeacherDataContext } from './TeacherDataContext'

export function useTeacherData() {
  const value = useContext(TeacherDataContext)
  if (!value) throw new Error('useTeacherData нужно вызывать внутри TeacherDataProvider')
  return value
}
