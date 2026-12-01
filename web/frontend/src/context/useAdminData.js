import { useContext } from 'react'
import { AdminDataContext } from './AdminDataContext'

export function useAdminData() {
  const value = useContext(AdminDataContext)
  if (!value) throw new Error('useAdminData нужно вызывать внутри AdminDataProvider')
  return value
}
