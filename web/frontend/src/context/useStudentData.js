import { useContext } from 'react'
import { StudentDataContext } from './StudentDataContext'

export function useStudentData() {
  const value = useContext(StudentDataContext)
  if (!value) throw new Error('useStudentData нужно вызывать внутри StudentDataProvider')
  return value
}
