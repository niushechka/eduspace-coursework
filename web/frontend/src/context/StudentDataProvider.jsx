import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as studentApi from '../api/student'
import { useRealtimeCabinet } from '../hooks/useRealtimeCabinet'
import { StudentDataContext } from './StudentDataContext'
import { useAuth } from './useAuth'

const EMPTY_DATA = {
  dashboard: {
    stats: { activeCourses: 0, weeklyLessons: 0, pendingHomework: 0, certificates: 0 },
    courses: [],
    deadlines: [],
    recentGrades: [],
  },
  courses: [],
  courseDetails: {},
  enrollments: {},
  notifications: [],
  unreadNotifications: 0,
}

async function fetchAllStudentData() {
  const [dashboard, courses, notificationsRes] = await Promise.all([
    studentApi.getDashboard(),
    studentApi.getCourses(),
    studentApi.getNotifications(30),
  ])

  const enrollments = {}
  for (const item of courses) {
    if (item.course?.id) {
      enrollments[item.course.id] = item.enrollment
    }
  }

  // Подгружаем структуры активных курсов для мгновенного поиска по кабинету и переходов.
  const activeIds = courses
    .filter((item) => item.enrollment?.uiStatus === 'enrolled' && item.course?.status !== 'blocked')
    .map((item) => item.course.id)

  const detailsEntries = await Promise.all(
    activeIds.map(async (id) => {
      try {
        const detail = await studentApi.getCourse(id)
        return [id, detail]
      } catch {
        return null
      }
    }),
  )

  return {
    dashboard,
    courses,
    courseDetails: Object.fromEntries(detailsEntries.filter(Boolean)),
    enrollments,
    notifications: notificationsRes.items,
    unreadNotifications: notificationsRes.unread,
  }
}

export default function StudentDataProvider({ children }) {
  const { user } = useAuth()
  const studentKey = user?.role === 'student' ? user.id : null

  const [state, setState] = useState({ key: null, data: EMPTY_DATA, error: '' })

  const reload = useCallback(async () => {
    if (!studentKey) return null
    try {
      const data = await fetchAllStudentData()
      setState({ key: studentKey, data, error: '' })
      return data
    } catch (error) {
      setState((prev) => ({
        key: studentKey,
        data: prev.key === studentKey ? prev.data : EMPTY_DATA,
        error: error.message || 'Не удалось загрузить данные кабинета',
      }))
      return null
    }
  }, [studentKey])

  useEffect(() => {
    if (!studentKey) return undefined
    let active = true
    fetchAllStudentData()
      .then((data) => {
        if (active) setState({ key: studentKey, data, error: '' })
      })
      .catch((error) => {
        if (active) {
          setState((prev) => ({
            key: studentKey,
            data: prev.key === studentKey ? prev.data : EMPTY_DATA,
            error: error.message || 'Не удалось загрузить данные кабинета',
          }))
        }
      })
    return () => {
      active = false
    }
  }, [studentKey])

  const ready = !studentKey || state.key === studentKey
  const data = studentKey && state.key === studentKey ? state.data : EMPTY_DATA
  const loading = Boolean(studentKey) && !ready
  const error = ready ? state.error : ''

  const courseDetailsRef = useRef({ key: null, map: {} })
  useEffect(() => {
    courseDetailsRef.current = { key: studentKey, map: data.courseDetails }
  }, [studentKey, data.courseDetails])

  const loadCourseDetail = useCallback(
    async (courseId, { force = false } = {}) => {
      if (!studentKey) return null
      const id = Number(courseId)
      const cached =
        courseDetailsRef.current.key === studentKey ? courseDetailsRef.current.map[id] : undefined
      if (!force && cached) return cached
      const detail = await studentApi.getCourse(id)
      courseDetailsRef.current = {
        key: studentKey,
        map: {
          ...(courseDetailsRef.current.key === studentKey ? courseDetailsRef.current.map : {}),
          [id]: detail,
        },
      }
      setState((prev) => {
        if (prev.key !== studentKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            courseDetails: { ...prev.data.courseDetails, [id]: detail },
          },
        }
      })
      return detail
    },
    [studentKey],
  )

  const requestEnrollment = useCallback(
    async (courseId) => {
      const id = Number(courseId)
      const enrollment = await studentApi.requestEnrollment(id)
      // Оптимистично отражаем заявку в каталоге, затем подтягиваем кабинет.
      setState((prev) => {
        if (prev.key !== studentKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            enrollments: { ...prev.data.enrollments, [id]: enrollment },
          },
        }
      })
      void reload()
      return enrollment
    },
    [reload, studentKey],
  )

  const cancelEnrollment = useCallback(
    async (courseId) => {
      const id = Number(courseId)
      const enrollment = await studentApi.cancelEnrollment(id)
      setState((prev) => {
        if (prev.key !== studentKey) return prev
        const enrollments = { ...prev.data.enrollments }
        if (enrollment) enrollments[id] = enrollment
        else delete enrollments[id]
        return { ...prev, data: { ...prev.data, enrollments } }
      })
      void reload()
      return enrollment
    },
    [reload, studentKey],
  )

  const markLessonDone = useCallback(
    async (lessonId) => {
      const res = await studentApi.markLessonDone(lessonId)
      void reload()
      return res
    },
    [reload],
  )

  const unmarkLessonDone = useCallback(
    async (lessonId) => {
      const res = await studentApi.unmarkLessonDone(lessonId)
      void reload()
      return res
    },
    [reload],
  )

  const readNotifications = useCallback(async () => {
    if (!studentKey) return
    setState((prev) => {
      if (prev.key !== studentKey) return prev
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
      await studentApi.readAllNotifications()
    } catch {
      // если запрос не удался, следующее обновление подтянет серверное состояние
    }
  }, [studentKey])

  const readNotification = useCallback(
    async (id) => {
      if (!studentKey || id == null) return
      setState((prev) => {
        if (prev.key !== studentKey) return prev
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
        await studentApi.readNotification(id)
      } catch {
        // если запрос не удался, следующее обновление подтянет серверное состояние
      }
    },
    [studentKey],
  )

  const applyNotification = useCallback(
    (item) => {
      if (!studentKey || !item?.id) return
      setState((prev) => {
        if (prev.key !== studentKey) return prev
        if (prev.data.notifications.some((n) => n.id === item.id)) return prev
        const notifications = [item, ...prev.data.notifications].slice(0, 50)
        const unreadNotifications = notifications.filter((n) => !n.read).length
        return { ...prev, data: { ...prev.data, notifications, unreadNotifications } }
      })
    },
    [studentKey],
  )

  useRealtimeCabinet({
    enabled: Boolean(studentKey),
    reload,
    applyNotification,
    acceptScopes: ['notifications', 'cabinet', 'homeworks', 'courses', 'enrollments', 'student'],
  })

  const value = useMemo(
    () => ({
      data,
      loading,
      error,
      reload,
      loadCourseDetail,
      requestEnrollment,
      cancelEnrollment,
      markLessonDone,
      unmarkLessonDone,
      readNotifications,
      readNotification,
    }),
    [
      data,
      loading,
      error,
      reload,
      loadCourseDetail,
      requestEnrollment,
      cancelEnrollment,
      markLessonDone,
      unmarkLessonDone,
      readNotifications,
      readNotification,
    ],
  )

  return <StudentDataContext.Provider value={value}>{children}</StudentDataContext.Provider>
}
