import { useEffect, useState } from 'react'
import * as adminApi from '../api/admin'
import * as studentApi from '../api/student'
import * as teacherApi from '../api/teacher'
import AdminLayout from '../components/AdminLayout'
import Button from '../components/Button'
import Card from '../components/Card'
import PageHeader from '../components/PageHeader'
import StudentLayout from '../components/StudentLayout'
import TeacherLayout from '../components/TeacherLayout'
import { useAdminData } from '../context/useAdminData'
import { useAuth } from '../context/useAuth'
import { useStudentData } from '../context/useStudentData'
import { useTeacherData } from '../context/useTeacherData'
import './NotificationsPage.css'

const PAGE_LIMIT = 100

function useRoleNotifications() {
  const { user } = useAuth()
  const student = useStudentData()
  const teacher = useTeacherData()
  const admin = useAdminData()

  if (user.role === 'teacher') {
    return {
      items: teacher.data.notifications,
      unread: teacher.data.unreadNotifications,
      error: teacher.error,
      reload: teacher.reload,
      onReadAll: teacher.readNotifications,
      onReadOne: teacher.readNotification,
      fetchList: () => teacherApi.getNotifications({ limit: PAGE_LIMIT }),
    }
  }

  if (user.role === 'admin') {
    return {
      items: admin.notifications,
      unread: admin.unreadNotifications,
      error: admin.error,
      reload: admin.reload,
      onReadAll: admin.readNotifications,
      onReadOne: admin.readNotification,
      fetchList: () => adminApi.getNotifications(PAGE_LIMIT),
    }
  }

  return {
    items: student.data.notifications,
    unread: student.data.unreadNotifications,
    error: student.error,
    reload: student.reload,
    onReadAll: student.readNotifications,
    onReadOne: student.readNotification,
    fetchList: () => studentApi.getNotifications(PAGE_LIMIT),
  }
}

function NotificationsContent() {
  const { items: cachedItems, unread, error, reload, onReadAll, onReadOne, fetchList } =
    useRoleNotifications()
  const [items, setItems] = useState(cachedItems)
  const [pageLoading, setPageLoading] = useState(true)
  const [pageError, setPageError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setPageLoading(true)
    setPageError(null)
    fetchList()
      .then((res) => {
        if (!cancelled) setItems(res.items)
      })
      .catch((err) => {
        if (!cancelled) {
          setPageError(err?.message || 'Не удалось загрузить уведомления')
          setItems(cachedItems)
        }
      })
      .finally(() => {
        if (!cancelled) setPageLoading(false)
      })
    return () => {
      cancelled = true
    }
    // полный список только при открытии страницы; кэш роли — запасной вариант
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // синхронизация статуса прочтения с колокольчиком в шапке
  useEffect(() => {
    setItems((prev) => {
      if (!prev.length) return cachedItems
      const byId = new Map(cachedItems.map((item) => [item.id, item]))
      return prev.map((item) => {
        const fresh = byId.get(item.id)
        return fresh ? { ...item, read: fresh.read, when: fresh.when ?? item.when } : item
      })
    })
  }, [cachedItems])

  const unreadCount = items.filter((item) => !item.read).length || unread || 0
  const busy = pageLoading && items.length === 0
  const showError = pageError || error

  const handleReadAll = async () => {
    setItems((prev) => prev.map((item) => ({ ...item, read: true })))
    await onReadAll()
  }

  const handleReadOne = async (id) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)))
    await onReadOne(id)
  }

  const handleReload = async () => {
    setPageLoading(true)
    setPageError(null)
    try {
      const res = await fetchList()
      setItems(res.items)
      await reload?.()
    } catch (err) {
      setPageError(err?.message || 'Не удалось загрузить уведомления')
    } finally {
      setPageLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Уведомления"
        sub={
          unreadCount > 0
            ? `Непрочитанных: ${unreadCount}`
            : items.length > 0
              ? 'Все уведомления прочитаны'
              : 'Здесь появятся важные события по курсам'
        }
        right={
          unreadCount > 0 ? (
            <Button kind="secondary" size="sm" onClick={handleReadAll}>
              Прочитать все
            </Button>
          ) : null
        }
      />

      <div className="notifications-page">
        {busy ? (
          <Card>
            <p className="notifications-page__empty">Загрузка…</p>
          </Card>
        ) : showError && items.length === 0 ? (
          <Card>
            <p className="notifications-page__empty">{showError}</p>
            <Button kind="secondary" size="sm" onClick={handleReload}>
              Повторить
            </Button>
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <p className="notifications-page__empty">Новых уведомлений нет</p>
          </Card>
        ) : (
          <ul className="notifications-page__list">
            {items.map((item) => (
              <li
                key={item.id}
                className={
                  item.read ? 'notifications-page__item' : 'notifications-page__item is-unread'
                }
              >
                <span className="notifications-page__text">{item.text}</span>
                <div className="notifications-page__meta">
                  <span className="notifications-page__when">{item.when}</span>
                  {!item.read && (
                    <button
                      type="button"
                      className="notifications-page__mark"
                      onClick={() => handleReadOne(item.id)}
                    >
                      Отметить как прочитанное
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

/** /notifications — полный список уведомлений в каркасе роли (как /profile и /search). */
export default function NotificationsPage() {
  const { user } = useAuth()
  const Layout =
    user.role === 'teacher' ? TeacherLayout : user.role === 'admin' ? AdminLayout : StudentLayout
  return (
    <Layout>
      <NotificationsContent />
    </Layout>
  )
}
