import { useCallback, useEffect, useMemo, useState } from 'react'
import * as adminApi from '../api/admin'
import { invalidateCatalogCache } from '../api/useCatalog'
import { AdminDataContext } from './AdminDataContext'
import { useAuth } from './useAuth'

const EMPTY_DATA = {
  users: [],
  categories: [],
  courses: [],
  pendingTeachers: 0,
  complaintCourses: 0,
}

async function fetchAllAdminData() {
  const [pendingRes, usersRes, categories, coursesRes] = await Promise.all([
    adminApi.getUsers({ role: 'teacher', status: 'pending', limit: 1 }),
    adminApi.getUsers({ limit: 100 }),
    adminApi.getCategories(),
    adminApi.getCourses(),
  ])
  return {
    users: usersRes.items,
    categories,
    courses: coursesRes.items,
    pendingTeachers: pendingRes.total ?? 0,
    complaintCourses: coursesRes.complaintCourses ?? 0,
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

  /* ----- Категории ----- */

  const addCategory = useCallback(
    async (values) => {
      const created = await adminApi.createCategory(values)
      invalidateCatalogCache()
      await reloadCategories()
      return created
    },
    [reloadCategories],
  )

  const updateCategory = useCallback(
    async (id, values) => {
      const updated = await adminApi.updateCategory(id, values)
      invalidateCatalogCache()
      await reloadCategories()
      return updated
    },
    [reloadCategories],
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

  const setCourseBlocked = useCallback(
    async (id, isBlocked, reason = '') => {
      const updated = await adminApi.updateCourse(id, { isBlocked, reason: isBlocked ? reason : '' })
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== adminKey) return prev
        const courses = patchById(prev.data.courses, id, updated)
        const complaintCourses = courses.filter((item) => item.complaints > 0 && !item.isBlocked).length
        return { ...prev, data: { ...prev.data, courses, complaintCourses } }
      })
      return updated
    },
    [adminKey],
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
      loading,
      error,
      reload,
      reloadPendingTeachers,
      reloadCategories,
      reloadCourses,
      addCategory,
      updateCategory,
      deleteCategory,
      setCourseBlocked,
      setLessonBlocked,
    }),
    [
      data,
      loading,
      error,
      reload,
      reloadPendingTeachers,
      reloadCategories,
      reloadCourses,
      addCategory,
      updateCategory,
      deleteCategory,
      setCourseBlocked,
      setLessonBlocked,
    ],
  )

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>
}
