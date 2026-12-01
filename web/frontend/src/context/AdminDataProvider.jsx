import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/http'
import { initialCategories, initialCourses, initialUsers } from '../data/admin'
import { AdminDataContext } from './AdminDataContext'
import { useAuth } from './useAuth'

// Пользователи администратора читаются из API на странице «Пользователи»; здесь — число заявок преподавателей.
// Категории, курсы и уроки хранятся в памяти. TODO: заменить на API, когда появятся эндпоинты.

const patchById = (list, id, patch) =>
  list.map((item) => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item))

export default function AdminDataProvider({ children }) {
  const [users] = useState(initialUsers)
  const [categories, setCategories] = useState(initialCategories)
  const [courses, setCourses] = useState(initialCourses)

  /* ----- Пользователи ----- */

  // TODO: `users` — моки, нужны только странице курсов (имена преподавателей); у курсов в API пока нет админ-эндпоинтов.
  const { user: me } = useAuth()
  const [pendingTeachers, setPendingTeachers] = useState(0)
  const isAdmin = me?.role === 'admin'

  /** Число преподавателей, ожидающих одобрения (GET /api/admin/users?status=pending). */
  const reloadPendingTeachers = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/users?role=teacher&status=pending&limit=1')
      setPendingTeachers(data.total)
    } catch {
      // счётчик в меню необязателен — остаётся прежнее значение
    }
  }, [])

  useEffect(() => {
    if (!isAdmin) return undefined
    let active = true
    api
      .get('/api/admin/users?role=teacher&status=pending&limit=1')
      .then((data) => {
        if (active) setPendingTeachers(data.total)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isAdmin])

  /* ----- Категории ----- */

  // TODO: POST /admin/categories
  const addCategory = useCallback((category) => {
    setCategories((prev) => [...prev, category])
  }, [])

  // TODO: PATCH /admin/categories/:id
  const updateCategory = useCallback((id, patch) => {
    setCategories((prev) => patchById(prev, id, patch))
  }, [])

  // TODO: DELETE /admin/categories/:id (сервер тоже должен запретить удаление непустой категории)
  const deleteCategory = useCallback((id) => {
    setCategories((prev) => prev.filter((item) => item.id !== id))
  }, [])

  /* ----- Курсы и уроки ----- */

  // TODO: PATCH /admin/courses/:id { is_blocked, reason }
  const setCourseBlocked = useCallback((id, isBlocked, reason = '') => {
    setCourses((prev) => patchById(prev, id, { isBlocked, reason: isBlocked ? reason : '' }))
  }, [])

  // TODO: PATCH /admin/lessons/:id { is_blocked, reason }
  const setLessonBlocked = useCallback((courseId, lessonId, isBlocked, reason = '') => {
    setCourses((prev) =>
      patchById(prev, courseId, (current) => ({
        modules: current.modules.map((module) => ({
          ...module,
          lessons: patchById(module.lessons, lessonId, { isBlocked, reason: isBlocked ? reason : '' }),
        })),
      })),
    )
  }, [])

  const complaintCourses = courses.filter((item) => item.complaints > 0 && !item.isBlocked).length

  const value = useMemo(
    () => ({
      users,
      categories,
      courses,
      pendingTeachers,
      complaintCourses,
      reloadPendingTeachers,
      addCategory,
      updateCategory,
      deleteCategory,
      setCourseBlocked,
      setLessonBlocked,
    }),
    [
      users,
      categories,
      courses,
      pendingTeachers,
      complaintCourses,
      reloadPendingTeachers,
      addCategory,
      updateCategory,
      deleteCategory,
      setCourseBlocked,
      setLessonBlocked,
    ],
  )

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>
}
