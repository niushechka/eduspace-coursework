import { useContext } from 'react'
import { RealtimeContext } from './RealtimeContext'

export function useRealtime() {
  const value = useContext(RealtimeContext)
  if (!value) {
    return {
      subscribe: () => () => {},
      status: 'closed',
    }
  }
  return value
}
