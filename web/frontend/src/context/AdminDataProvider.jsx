import { useCallback, useEffect, useMemo, useState } from 'react'
import * as adminApi from '../api/admin'
import { invalidateCatalogCache } from '../api/useCatalog'
import { useRealtimeCabinet } from '../hooks/useRealtimeCabinet'
import { AdminDataContext } from './AdminDataContext'
import { useAuth } from './useAuth'

const EMPTY_DATA = {
  users: [],
  categories: [],
  courses: [],
  pendingTeachers: 0,
  complaintCourses: 0,
  pendingUnblockRequests: 0,
  notifications: [],
  unreadNotifications: 0,
}

async function fetchAllAdminData() {
  const [pendingRes, usersRes, categories, coursesRes, notificationsRes] = await Promise.all([
    adminApi.getUsers({ role: 'teacher', status: 'pending', limit: 1 }),
    adminApi.getUsers({ limit: 100 }),
    adminApi.getCategories(),
    adminApi.getCourses(),
    adminApi.getNotifications(30),
  ])
  return {
    users: usersRes.items,
    categories,
    courses: coursesRes.items,
    pendingTeachers: pendingRes.total ?? 0,
    complaintCourses: coursesRes.complaintCourses ?? 0,
    pendingUnblockRequests: coursesRes.pendingUnblockRequests ?? 0,
    notifications: notificationsRes.items,
    unreadNotifications: notificationsRes.unread,
  }
}

const patchById = (list, id, patch) =>
  list.map((item) => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item))

export default function AdminDataProvider({ children }) {
  const { user: me } = useAuth()
  const adminKey = me?.role === 'admin' ? me.id : null

  const [state, setState] = useState({ key: null, data: EMPTY_DATA, error: '' })

  const reload = useCallback(async () => {
    if (!adminKey) return null
    try {
      const data = await fetchAllAdminData()
      setState({ key: adminKey, data, error: '' })
      return data
    } catch (error) {
      setState((prev) => ({
        key: adminKey,
        data: prev.key === adminKey ? prev.data : EMPTY_DATA,
        error: error.message || 'Не удалось загрузить данные администратора',
      }))
      return null
    }
  }, [adminKey])

  useEffect(() => {
    if (!adminKey) return undefined
    let active = true
    fetchAllAdminData()
      .then((data) => {
        if (active) setState({ key: adminKey, data, error: '' })
      })
      .catch((error) => {
        if (active) {
          setState((prev) => ({
            key: adminKey,
            data: prev.key === adminKey ? prev.data : EMPTY_DATA,
            error: error.message || 'Не удалось загрузить данные администратора',
          }))
        }
      })
    return () => {
      active = false
    }
  }, [adminKey])

  const ready = !adminKey || state.key === adminKey
  const data = adminKey && state.key === adminKey ? state.data : EMPTY_DATA
  const loading = Boolean(adminKey) && !ready
  const error = ready ? state.error : ''

  const reloadPendingTeachers = useCallback(async () => {
    if (!adminKey) return
    try {
      const [pendingRes, usersRes] = await Promise.all([
        adminApi.getUsers({ role: 'teacher', status: 'pending', limit: 1 }),
        adminApi.getUsers({ limit: 100 }),
      ])
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            pendingTeachers: pendingRes.total ?? 0,
            users: usersRes.items,
          },
        }
      })
    } catch {
      // счётчик в меню необязателен — остаётся прежнее значение
    }
  }, [adminKey])

  /** Патч пользователя в кэше админки из ответа PATCH (без полного reload). */
  const updateUser = useCallback(
    (updated) => {
      if (!adminKey || !updated?.id) return
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const users = patchById(prev.data.users, updated.id, updated)
        const pendingTeachers = users.filter((item) => item.role === 'teacher' && item.status === 'pending').length
        return { ...prev, data: { ...prev.data, users, pendingTeachers } }
      })
    },
    [adminKey],
  )

  /** Удаление пользователя из кэша (отклонение заявки преподавателя). */
  const removeUser = useCallback(
    (id) => {
      if (!adminKey || id == null) return
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const users = prev.data.users.filter((item) => item.id !== id)
        const pendingTeachers = users.filter((item) => item.role === 'teacher' && item.status === 'pending').length
        return { ...prev, data: { ...prev.data, users, pendingTeachers } }
      })
    },
    [adminKey],
  )

  const reloadCategories = useCallback(async () => {
    if (!adminKey) return
    try {
      const categories = await adminApi.getCategories()
      setState((prev) => (prev.key === adminKey ? { ...prev, data: { ...prev.data, categories }, error: '' } : prev))
    } catch (error) {
      setState((prev) =>
        prev.key === adminKey ? { ...prev, error: error.message || 'Не удалось загрузить категории' } : prev,
      )
    }
  }, [adminKey])

  const reloadCourses = useCallback(async () => {
    if (!adminKey) return
    try {
      const coursesRes = await adminApi.getCourses()
      setState((prev) =>
        prev.key === adminKey
          ? {
              ...prev,
              data: {
                ...prev.data,
                courses: coursesRes.items,
                complaintCourses: coursesRes.complaintCourses ?? 0,
                pendingUnblockRequests: coursesRes.pendingUnblockRequests ?? 0,
              },
              error: '',
            }
          : prev,
      )
    } catch (error) {
      setState((prev) =>
        prev.key === adminKey ? { ...prev, error: error.message || 'Не удалось загрузить курсы' } : prev,
      )
    }
  }, [adminKey])

  const applyCourseUpdate = useCallback(
    (updated) => {
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const courses = patchById(prev.data.courses, updated.id, updated)
        const complaintCourses = courses.filter((item) => item.complaints > 0 && !item.isBlocked).length
        const pendingUnblockRequests = courses.filter((item) => item.unblockRequestPending).length
        return { ...prev, data: { ...prev.data, courses, complaintCourses, pendingUnblockRequests } }
      })
    },
    [adminKey],
  )

  const readNotifications = useCallback(async () => {
    if (!adminKey) return
    setState((prev) => {
      if (prev.key !== adminKey) return prev
      return {
        ...prev,
        data: {
          ...prev.data,
          notifications: prev.data.notifications.map((item) => ({ ...item, read: true })),
          unreadNotifications: 0,
        },
      }
    })
    try {
      await adminApi.readAllNotifications()
    } catch {
      // если запрос не удался, следующее обновление подтянет серверное состояние
    }
  }, [adminKey])

  const readNotification = useCallback(
    async (id) => {
      if (!adminKey || id == null) return
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const notifications = prev.data.notifications.map((item) =>
          item.id === id ? { ...item, read: true } : item,
        )
        const unreadNotifications = notifications.filter((item) => !item.read).length
        return {
          ...prev,
          data: { ...prev.data, notifications, unreadNotifications },
        }
      })
      try {
        await adminApi.readNotification(id)
      } catch {
        // если запрос не удался, следующее обновление подтянет серверное состояние
      }
    },
    [adminKey],
  )

  const applyNotification = useCallback(
    (item) => {
      if (!adminKey || !item?.id) return
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        if (prev.data.notifications.some((n) => n.id === item.id)) return prev
        const notifications = [item, ...prev.data.notifications].slice(0, 50)
        const unreadNotifications = notifications.filter((n) => !n.read).length
        return { ...prev, data: { ...prev.data, notifications, unreadNotifications } }
      })
    },
    [adminKey],
  )

  useRealtimeCabinet({
    enabled: Boolean(adminKey),
    reload,
    applyNotification,
    acceptScopes: ['notifications', 'cabinet', 'admin'],
  })

  /* ----- Категории ----- */

  const addCategory = useCallback(
    async (values) => {
      const created = await adminApi.createCategory(values)
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const item = { ...created, coursesCount: created.coursesCount ?? 0 }
        return { ...prev, data: { ...prev.data, categories: [...prev.data.categories, item] }, error: '' }
      })
      return created
    },
    [adminKey],
  )

  const updateCategory = useCallback(
    async (id, values) => {
      const updated = await adminApi.updateCategory(id, values)
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            categories: prev.data.categories.map((item) =>
              item.id === id ? { ...item, ...updated, coursesCount: updated.coursesCount ?? item.coursesCount } : item,
            ),
          },
          error: '',
        }
      })
      return updated
    },
    [adminKey],
  )

  const deleteCategory = useCallback(
    async (id) => {
      await adminApi.deleteCategory(id)
      invalidateCatalogCache()
      setState((prev) =>
        prev.key === adminKey
          ? { ...prev, data: { ...prev.data, categories: prev.data.categories.filter((c) => c.id !== id) } }
          : prev,
      )
    },
    [adminKey],
  )

  /* ----- Курсы и уроки ----- */

  const updateCourse = useCallback(
    async (id, patch) => {
      const updated = await adminApi.updateCourse(id, patch)
      invalidateCatalogCache()
      applyCourseUpdate(updated)
      return updated
    },
    [applyCourseUpdate],
  )

  const setCourseBlocked = useCallback(
    async (id, isBlocked, reason = '') => {
      const updated = await updateCourse(id, { isBlocked, reason: isBlocked ? reason : '' })
      return updated
    },
    [updateCourse],
  )

  const resolveUnblockRequest = useCallback(
    async (id, { action, note = '' }) => {
      const updated = await adminApi.resolveUnblockRequest(id, { action, note })
      invalidateCatalogCache()
      applyCourseUpdate(updated)
      return updated
    },
    [applyCourseUpdate],
  )

  const setLessonBlocked = useCallback(
    async (courseId, lessonId, isBlocked, reason = '') => {
      await adminApi.updateLesson(lessonId, { isBlocked, reason: isBlocked ? reason : '' })
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: patchById(prev.data.courses, courseId, (current) => ({
              modules: current.modules.map((module) => ({
                ...module,
                lessons: patchById(module.lessons, lessonId, { isBlocked, reason: isBlocked ? reason : '' }),
              })),
            })),
          },
        }
      })
    },
    [adminKey],
  )

  const value = useMemo(
    () => ({
      users: data.users,
      categories: data.categories,
      courses: data.courses,
      pendingTeachers: data.pendingTeachers,
      complaintCourses: data.complaintCourses,
      pendingUnblockRequests: data.pendingUnblockRequests,
      notifications: data.notifications,
      unreadNotifications: data.unreadNotifications,
      loading,
      error,
      reload,
      reloadPendingTeachers,
      updateUser,
      removeUser,
      reloadCategories,
      reloadCourses,
      readNotifications,
      readNotification,
      addCategory,
      updateCategory,
      deleteCategory,
      updateCourse,
      setCourseBlocked,
      resolveUnblockRequest,
      setLessonBlocked,
    }),
    [
      data,
      loading,
      error,
      reload,
      reloadPendingTeachers,
      updateUser,
      removeUser,
      reloadCategories,
      reloadCourses,
      readNotifications,
      readNotification,
      addCategory,
      updateCategory,
      deleteCategory,
      updateCourse,
      setCourseBlocked,
      resolveUnblockRequest,
      setLessonBlocked,
    ],
  )

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>
}
