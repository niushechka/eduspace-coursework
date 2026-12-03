import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { connectRealtime } from '../api/realtime'
import Button from '../components/Button'
import '../components/ConfirmDialog.css'
import { RealtimeContext } from './RealtimeContext'
import { useAuth } from './useAuth'

const AUTH_CHANNEL = 'eduspace-auth'

/**
 * Держит SSE-соединение, пока есть access-токен.
 * Раздаёт события подписчикам (провайдеры кабинетов) и обрабатывает
 * account.blocked / session.revoked / course.changed на уровне UI.
 */
export default function RealtimeProvider({ children }) {
  const { accessToken, applyUser, closeSessionForBlock, setSessionNotice } = useAuth()
  const navigate = useNavigate()
  const listenersRef = useRef(new Set())
  const [status, setStatus] = useState('closed')
  const [blockDialog, setBlockDialog] = useState(null)
  const [courseDialog, setCourseDialog] = useState(null)
  const tokenRef = useRef(accessToken)
  tokenRef.current = accessToken

  const subscribe = useCallback((handler) => {
    listenersRef.current.add(handler)
    return () => listenersRef.current.delete(handler)
  }, [])

  const emit = useCallback((event) => {
    for (const handler of [...listenersRef.current]) {
      try {
        handler(event)
      } catch {
        // подписчик не должен ронять шину
      }
    }
  }, [])

  const authChannelRef = useRef(null)

  // Кросс-вкладочная синхронизация выхода (тот же браузер)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const channel = new BroadcastChannel(AUTH_CHANNEL)
    authChannelRef.current = channel
    channel.onmessage = (message) => {
      const data = message.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'account.blocked') {
        setBlockDialog({
          message: data.message || 'Ваша учётная запись заблокирована администратором. Обратитесь к администратору.',
        })
      }
      if (data.type === 'session.revoked') {
        setSessionNotice?.('expired')
        closeSessionForBlock?.()
        navigate('/login', { replace: true })
      }
    }
    return () => {
      authChannelRef.current = null
      channel.close()
    }
  }, [closeSessionForBlock, navigate, setSessionNotice])

  useEffect(() => {
    if (!accessToken) {
      setStatus('closed')
      return undefined
    }

    const connection = connectRealtime({
      getToken: () => tokenRef.current,
      onStatus: setStatus,
      onEvent: (event) => {
        if (!event || typeof event !== 'object') return

        if (event.type === 'account.blocked') {
          const message =
            event.message ||
            'Ваша учётная запись заблокирована администратором. Обратитесь к администратору.'
          setBlockDialog({ message })
          try {
            authChannelRef.current?.postMessage({ type: 'account.blocked', message })
          } catch {
            // ignore
          }
          return
        }

        if (event.type === 'session.revoked') {
          setSessionNotice?.('expired')
          closeSessionForBlock?.()
          try {
            authChannelRef.current?.postMessage({ type: 'session.revoked' })
          } catch {
            // ignore
          }
          navigate('/login', { replace: true })
          return
        }

        if (event.type === 'user.updated' && event.user) {
          applyUser?.(event.user)
        }

        if (event.type === 'course.changed' && event.isBlocked) {
          const path = typeof window !== 'undefined' ? window.location.pathname : ''
          const onCourse =
            event.courseId != null &&
            (path.startsWith(`/courses/${event.courseId}`) ||
              path.startsWith(`/teacher/courses/${event.courseId}`) ||
              path.startsWith('/learning'))
          if (onCourse) {
            setCourseDialog({
              title: 'Курс заблокирован',
              message:
                event.message ||
                `Курс «${event.title ?? ''}» заблокирован администратором. Доступ к обучению временно закрыт.`,
              redirectTo: path.startsWith('/teacher') ? '/teacher/courses' : '/my-courses',
            })
          }
        }

        emit(event)
      },
    })

    return () => connection.stop()
  }, [accessToken, applyUser, closeSessionForBlock, emit, navigate, setSessionNotice])

  const acknowledgeBlock = useCallback(() => {
    const message = blockDialog?.message
    setBlockDialog(null)
    setSessionNotice?.('blocked', message)
    closeSessionForBlock?.()
    navigate('/login', { replace: true })
  }, [blockDialog, closeSessionForBlock, navigate, setSessionNotice])

  const acknowledgeCourse = useCallback(() => {
    const to = courseDialog?.redirectTo || '/my-courses'
    setCourseDialog(null)
    navigate(to, { replace: true })
  }, [courseDialog, navigate])

  const value = useMemo(() => ({ subscribe, status }), [subscribe, status])

  return (
    <RealtimeContext.Provider value={value}>
      {children}
      {blockDialog && (
        <div className="confirm-overlay" role="presentation">
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="account-blocked-title"
            aria-describedby="account-blocked-message"
          >
            <h2 id="account-blocked-title" className="confirm-dialog__title">
              Учётная запись заблокирована
            </h2>
            <p id="account-blocked-message" className="confirm-dialog__message">
              {blockDialog.message}
            </p>
            <div className="confirm-dialog__actions">
              <Button kind="dark" onClick={acknowledgeBlock}>
                Понятно
              </Button>
            </div>
          </div>
        </div>
      )}
      {courseDialog && (
        <div className="confirm-overlay" role="presentation">
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="course-blocked-title"
            aria-describedby="course-blocked-message"
          >
            <h2 id="course-blocked-title" className="confirm-dialog__title">
              {courseDialog.title}
            </h2>
            <p id="course-blocked-message" className="confirm-dialog__message">
              {courseDialog.message}
            </p>
            <div className="confirm-dialog__actions">
              <Button kind="dark" onClick={acknowledgeCourse}>
                Перейти к курсам
              </Button>
            </div>
          </div>
        </div>
      )}
    </RealtimeContext.Provider>
  )
}
