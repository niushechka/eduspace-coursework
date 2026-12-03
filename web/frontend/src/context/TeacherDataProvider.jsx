import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as teacherApi from '../api/teacher'
import { invalidateCatalogCache } from '../api/useCatalog'
import { useRealtimeCabinet } from '../hooks/useRealtimeCabinet'
import { courseCounts } from '../utils/teacher'
import { TeacherDataContext } from './TeacherDataContext'
import { useAuth } from './useAuth'

const EMPTY_DATA = {
  courses: [],
  courseDetails: {},
  courseStudents: {},
  requests: [],
  submissions: [],
  notifications: [],
  unreadNotifications: 0,
}

async function fetchTeacherOverview() {
  const [courses, requests, submissions, notificationsRes] = await Promise.all([
    teacherApi.getCourses(),
    teacherApi.getRequests(),
    teacherApi.getSubmissions(),
    teacherApi.getNotifications({ limit: 50 }),
  ])
  return {
    courses,
    requests,
    submissions,
    notifications: notificationsRes.items,
    unreadNotifications: notificationsRes.unread,
  }
}

async function fetchTeacherExtras(courses) {
  const [detailsEntries, studentsEntries] = await Promise.all([
    Promise.all(
      courses.map(async (c) => {
        try {
          return [c.id, await teacherApi.getCourse(c.id)]
        } catch {
          return null
        }
      }),
    ),
    Promise.all(
      courses.map(async (c) => {
        try {
          return [c.id, await teacherApi.getCourseStudents(c.id)]
        } catch {
          return null
        }
      }),
    ),
  ])
  return {
    courseDetails: Object.fromEntries(detailsEntries.filter(Boolean)),
    courseStudents: Object.fromEntries(studentsEntries.filter(Boolean)),
  }
}

function sameOptions(a = [], b = []) {
  if (a.length !== b.length) return false
  return a.every(
    (opt, idx) =>
      opt.text.trim() === (b[idx]?.text ?? '').trim() && Boolean(opt.correct) === Boolean(b[idx]?.correct),
  )
}

function relocateList(list, fromIndex, toIndex) {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) {
    return null
  }
  const next = [...list]
  const [item] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, item)
  return next
}

function resolveLocalTarget(fromIndex, move) {
  if (typeof move === 'number') return fromIndex + move
  if (move && typeof move === 'object' && move.toIndex !== undefined) return Number(move.toIndex)
  if (move && typeof move === 'object' && move.dir !== undefined) return fromIndex + Number(move.dir)
  return fromIndex
}

export default function TeacherDataProvider({ children }) {
  const { user } = useAuth()
  const teacherKey = user?.role === 'teacher' && user?.status !== 'pending' ? user.id : null

  const [state, setState] = useState({ key: null, data: EMPTY_DATA, error: '' })

  const reload = useCallback(async () => {
    if (!teacherKey) return null
    try {
      const overview = await fetchTeacherOverview()
      const extras = await fetchTeacherExtras(overview.courses)
      const next = { ...overview, ...extras }
      setState({ key: teacherKey, data: next, error: '' })
      return next
    } catch (error) {
      setState((prev) => ({
        key: teacherKey,
        data: prev.key === teacherKey ? prev.data : EMPTY_DATA,
        error: error.message || 'Не удалось загрузить данные кабинета преподавателя',
      }))
      return null
    }
  }, [teacherKey])

  useEffect(() => {
    if (!teacherKey) return undefined
    let active = true
    fetchTeacherOverview()
      .then(async (overview) => {
        if (!active) return
        setState((prev) => ({
          key: teacherKey,
          data: {
            ...(prev.key === teacherKey ? prev.data : EMPTY_DATA),
            ...overview,
          },
          error: '',
        }))
        const extras = await fetchTeacherExtras(overview.courses)
        if (!active) return
        setState((prev) => {
          if (prev.key !== teacherKey) return prev
          return {
            key: teacherKey,
            data: { ...prev.data, ...extras },
            error: '',
          }
        })
      })
      .catch((error) => {
        if (active) {
          setState((prev) => ({
            key: teacherKey,
            data: prev.key === teacherKey ? prev.data : EMPTY_DATA,
            error: error.message || 'Не удалось загрузить данные кабинета преподавателя',
          }))
        }
      })
    return () => {
      active = false
    }
  }, [teacherKey])

  const ready = !teacherKey || state.key === teacherKey
  const data = teacherKey && state.key === teacherKey ? state.data : EMPTY_DATA
  const loading = Boolean(teacherKey) && !ready
  const error = ready ? state.error : ''

  const patchCourseDetail = useCallback(
    (courseId, updater) => {
      const id = Number(courseId)
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const existing = prev.data.courseDetails[id]
        if (!existing) return prev
        const updated = updater(existing)
        const counts = courseCounts(updated)
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: prev.data.courses.map((c) => (c.id === id ? { ...c, counts } : c)),
            courseDetails: { ...prev.data.courseDetails, [id]: { ...updated, counts } },
          },
        }
      })
    },
    [teacherKey],
  )

  const refreshCoursesList = useCallback(async () => {
    if (!teacherKey) return
    try {
      const courses = await teacherApi.getCourses()
      setState((prev) => (prev.key === teacherKey ? { ...prev, data: { ...prev.data, courses } } : prev))
    } catch {
      // игнорируем фоновое обновление счётчиков
    }
  }, [teacherKey])

  const courseDetailsRef = useRef({ key: null, map: {} })
  const courseStudentsRef = useRef({ key: null, map: {} })
  useEffect(() => {
    courseDetailsRef.current = { key: teacherKey, map: data.courseDetails }
  }, [teacherKey, data.courseDetails])
  useEffect(() => {
    courseStudentsRef.current = { key: teacherKey, map: data.courseStudents }
  }, [teacherKey, data.courseStudents])

  const loadCourse = useCallback(
    async (courseId, { force = false } = {}) => {
      const id = Number(courseId)
      const cached =
        courseDetailsRef.current.key === teacherKey ? courseDetailsRef.current.map[id] : undefined
      if (!force && cached) return cached
      const detail = await teacherApi.getCourse(id)
      courseDetailsRef.current = {
        key: teacherKey,
        map: {
          ...(courseDetailsRef.current.key === teacherKey ? courseDetailsRef.current.map : {}),
          [id]: detail,
        },
      }
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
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
    [teacherKey],
  )

  const loadCourseStudents = useCallback(
    async (courseId, { force = false } = {}) => {
      const id = Number(courseId)
      const cached =
        courseStudentsRef.current.key === teacherKey ? courseStudentsRef.current.map[id] : undefined
      if (!force && cached) return cached
      const res = await teacherApi.getCourseStudents(id)
      courseStudentsRef.current = {
        key: teacherKey,
        map: {
          ...(courseStudentsRef.current.key === teacherKey ? courseStudentsRef.current.map : {}),
          [id]: res,
        },
      }
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            courseStudents: { ...prev.data.courseStudents, [id]: res },
          },
        }
      })
      return res
    },
    [teacherKey],
  )

  const createCourse = useCallback(
    async (values) => {
      const created = await teacherApi.createCourse(values)
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: [
              ...prev.data.courses,
              {
                ...created,
                counts: created.counts ?? { lessons: 0, tests: 0, homework: 0 },
                studentsCount: created.studentsCount ?? 0,
                pendingRequests: 0,
                modules: undefined,
              },
            ],
            courseDetails: {
              ...prev.data.courseDetails,
              [created.id]: { ...created, modules: created.modules ?? [] },
            },
          },
        }
      })
      return created
    },
    [teacherKey],
  )

  const updateCourse = useCallback(
    async (courseId, patch) => {
      const id = Number(courseId)
      const updated = await teacherApi.updateCourse(id, patch)
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const prevDetail = prev.data.courseDetails[id]
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: prev.data.courses.map((c) =>
              c.id === id
                ? {
                    ...c,
                    ...updated,
                    counts: updated.counts ?? c.counts,
                    modules: undefined,
                  }
                : c,
            ),
            courseDetails: prevDetail
              ? {
                  ...prev.data.courseDetails,
                  [id]: {
                    ...prevDetail,
                    ...updated,
                    counts: updated.counts ?? prevDetail.counts,
                    modules: prevDetail.modules,
                  },
                }
              : prev.data.courseDetails,
          },
        }
      })
      return updated
    },
    [teacherKey],
  )

  const setCourseStatus = useCallback((courseId, status) => updateCourse(courseId, { status }), [updateCourse])

  const requestCourseUnblock = useCallback(
    async (courseId, message = '') => {
      const id = Number(courseId)
      const unblockRequest = await teacherApi.requestCourseUnblock(id, message)
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const patch = { unblockRequest, unblockRequestPending: true }
        const prevDetail = prev.data.courseDetails[id]
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: prev.data.courses.map((c) => (c.id === id ? { ...c, ...patch } : c)),
            courseDetails: prevDetail
              ? { ...prev.data.courseDetails, [id]: { ...prevDetail, ...patch } }
              : prev.data.courseDetails,
          },
        }
      })
      return unblockRequest
    },
    [teacherKey],
  )

  const deleteCourse = useCallback(
    async (courseId) => {
      const id = Number(courseId)
      await teacherApi.deleteCourse(id)
      invalidateCatalogCache()
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const courseDetails = { ...prev.data.courseDetails }
        delete courseDetails[id]
        const courseStudents = { ...prev.data.courseStudents }
        delete courseStudents[id]
        return {
          ...prev,
          data: {
            ...prev.data,
            courses: prev.data.courses.filter((c) => c.id !== id),
            courseDetails,
            courseStudents,
          },
        }
      })
    },
    [teacherKey],
  )

  const addModule = useCallback(
    async (courseId, title = 'Новый модуль') => {
      const id = Number(courseId)
      const mod = await teacherApi.addModule(id, title)
      patchCourseDetail(id, (course) => ({ ...course, modules: [...course.modules, mod] }))
      return mod
    },
    [patchCourseDetail],
  )

  const renameModule = useCallback(
    async (courseId, moduleId, title) => {
      const mod = await teacherApi.renameModule(moduleId, title)
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.map((m) => (m.id === moduleId ? { ...m, title: mod.title } : m)),
      }))
      return mod
    },
    [patchCourseDetail],
  )

  const deleteModule = useCallback(
    async (courseId, moduleId) => {
      await teacherApi.deleteModule(moduleId)
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.filter((m) => m.id !== moduleId),
      }))
      void refreshCoursesList()
    },
    [patchCourseDetail, refreshCoursesList],
  )

  const syncCourseModules = useCallback(
    (courseId, modules) => {
      const id = Number(courseId)
      const prev = courseDetailsRef.current.key === teacherKey ? courseDetailsRef.current.map[id] : null
      if (prev) {
        courseDetailsRef.current = {
          key: teacherKey,
          map: { ...courseDetailsRef.current.map, [id]: { ...prev, modules } },
        }
      }
      patchCourseDetail(courseId, (course) => ({ ...course, modules }))
    },
    [patchCourseDetail, teacherKey],
  )

  const moveModule = useCallback(
    async (courseId, moduleId, move) => {
      const id = Number(courseId)
      const detail = courseDetailsRef.current.key === teacherKey ? courseDetailsRef.current.map[id] : null
      const fromIndex = detail?.modules?.findIndex((m) => m.id === moduleId) ?? -1
      const toIndex = resolveLocalTarget(fromIndex, move)
      const optimistic = detail && fromIndex >= 0 ? relocateList(detail.modules, fromIndex, toIndex) : null
      const snapshot = detail?.modules
      if (optimistic) syncCourseModules(courseId, optimistic)
      try {
        const modules = await teacherApi.moveModule(moduleId, move)
        syncCourseModules(courseId, modules)
        return modules
      } catch (err) {
        if (snapshot) syncCourseModules(courseId, snapshot)
        throw err
      }
    },
    [syncCourseModules, teacherKey],
  )

  const addItem = useCallback(
    async (courseId, moduleId, itemType, body = {}) => {
      const item = await teacherApi.addItem(moduleId, itemType, body)
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.map((m) => (m.id === moduleId ? { ...m, items: [...m.items, item] } : m)),
      }))
      void refreshCoursesList()
      return item
    },
    [patchCourseDetail, refreshCoursesList],
  )

  const updateItem = useCallback(
    async (courseId, itemType, itemId, patch) => {
      const updated = await teacherApi.updateItem(itemType, itemId, patch)
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.map((m) => ({
          ...m,
          items: m.items.map((item) => (item.type === itemType && item.id === itemId ? updated : item)),
        })),
      }))
      return updated
    },
    [patchCourseDetail],
  )

  const applyLessonItem = useCallback(
    (courseId, lessonId, updated) => {
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.map((m) => ({
          ...m,
          items: m.items.map((item) => (item.type === 'lesson' && item.id === lessonId ? updated : item)),
        })),
      }))
      return updated
    },
    [patchCourseDetail],
  )

  const uploadLessonVideo = useCallback(
    async (courseId, lessonId, file, durationSeconds) => {
      const updated = await teacherApi.uploadLessonVideo(lessonId, file, durationSeconds)
      return applyLessonItem(courseId, lessonId, updated)
    },
    [applyLessonItem],
  )

  const removeLessonVideo = useCallback(
    async (courseId, lessonId) => {
      const updated = await teacherApi.removeLessonVideo(lessonId)
      return applyLessonItem(courseId, lessonId, updated)
    },
    [applyLessonItem],
  )

  const deleteItem = useCallback(
    async (courseId, itemType, itemId) => {
      await teacherApi.deleteItem(itemType, itemId)
      patchCourseDetail(courseId, (course) => ({
        ...course,
        modules: course.modules.map((m) => ({
          ...m,
          items: m.items.filter((item) => !(item.type === itemType && item.id === itemId)),
        })),
      }))
      void refreshCoursesList()
    },
    [patchCourseDetail, refreshCoursesList],
  )

  const moveItem = useCallback(
    async (courseId, itemType, itemId, move) => {
      const id = Number(courseId)
      const detail = courseDetailsRef.current.key === teacherKey ? courseDetailsRef.current.map[id] : null
      let snapshot = null
      if (detail) {
        const moduleIndex = detail.modules.findIndex((m) =>
          m.items.some((item) => item.type === itemType && item.id === itemId),
        )
        if (moduleIndex >= 0) {
          const mod = detail.modules[moduleIndex]
          const fromIndex = mod.items.findIndex((item) => item.type === itemType && item.id === itemId)
          const toIndex = resolveLocalTarget(fromIndex, move)
          const nextItems = relocateList(mod.items, fromIndex, toIndex)
          if (nextItems) {
            snapshot = detail.modules
            syncCourseModules(
              courseId,
              detail.modules.map((m, i) => (i === moduleIndex ? { ...m, items: nextItems } : m)),
            )
          }
        }
      }
      try {
        const modules = await teacherApi.moveItem(itemType, itemId, move)
        syncCourseModules(courseId, modules)
        return modules
      } catch (err) {
        if (snapshot) syncCourseModules(courseId, snapshot)
        throw err
      }
    },
    [syncCourseModules, teacherKey],
  )

  const saveTest = useCallback(
    async (courseId, testId, originalQuestions, values) => {
      const origMap = new Map((originalQuestions ?? []).map((q) => [q.id, q]))
      const nextIds = new Set(values.questions.map((q) => q.id))

      // 1. Удаляем удалённые вопросы
      for (const orig of originalQuestions ?? []) {
        if (!nextIds.has(orig.id)) {
          await teacherApi.deleteQuestion(orig.id)
        }
      }

      // 2. Обновляем существующие и создаём новые вопросы
      for (const q of values.questions) {
        const orig = origMap.get(q.id)
        if (!orig) {
          await teacherApi.addQuestion(testId, {
            text: q.text.trim(),
            explanation: q.explain?.trim() ?? '',
            options: q.options.map((o) => ({ text: o.text.trim(), correct: Boolean(o.correct) })),
          })
        } else {
          const body = {
            text: q.text.trim(),
            explanation: q.explain?.trim() ?? '',
          }
          if (!sameOptions(orig.options, q.options)) {
            body.options = q.options.map((o) => ({ text: o.text.trim(), correct: Boolean(o.correct) }))
          }
          await teacherApi.updateQuestion(q.id, body)
        }
      }

      // 3. Обновляем параметры теста (после синхронизации вопросов, чтобы passScore <= total)
      await teacherApi.updateItem('test', testId, {
        title: values.title.trim(),
        timeLimitMin: Number(values.timeLimitMin),
        maxAttempts: Number(values.maxAttempts),
        passScore: Number(values.passScore),
        showExplanations: Boolean(values.showExplanations),
      })

      // 4. Перезагружаем дерево курса, чтобы получить актуальные DB ID вопросов и вариантов
      return loadCourse(courseId, { force: true })
    },
    [loadCourse],
  )

  const acceptRequest = useCallback(
    async (enrollmentId, courseId) => {
      await teacherApi.updateEnrollment(enrollmentId, 'active')
      // Сразу убираем заявку из списка и уменьшаем счётчик курса.
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const requests = prev.data.requests.filter(
          (item) => (item.enrollmentId ?? item.id) !== enrollmentId,
        )
        const courses = prev.data.courses.map((course) =>
          courseId && course.id === Number(courseId)
            ? {
                ...course,
                pendingRequests: Math.max(0, (course.pendingRequests ?? 0) - 1),
                studentsCount: (course.studentsCount ?? 0) + 1,
              }
            : course,
        )
        return { ...prev, data: { ...prev.data, requests, courses } }
      })
      void Promise.all([teacherApi.getRequests(), teacherApi.getCourses()]).then(([requests, courses]) => {
        setState((prev) => (prev.key === teacherKey ? { ...prev, data: { ...prev.data, requests, courses } } : prev))
      })
      if (courseId) void loadCourseStudents(courseId, { force: true })
    },
    [teacherKey, loadCourseStudents],
  )

  const declineRequest = useCallback(
    async (enrollmentId) => {
      await teacherApi.updateEnrollment(enrollmentId, 'rejected')
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        const removed = prev.data.requests.find((item) => (item.enrollmentId ?? item.id) === enrollmentId)
        const requests = prev.data.requests.filter((item) => (item.enrollmentId ?? item.id) !== enrollmentId)
        const courses = removed
          ? prev.data.courses.map((course) =>
              course.id === removed.courseId
                ? { ...course, pendingRequests: Math.max(0, (course.pendingRequests ?? 0) - 1) }
                : course,
            )
          : prev.data.courses
        return { ...prev, data: { ...prev.data, requests, courses } }
      })
      void Promise.all([teacherApi.getRequests(), teacherApi.getCourses()]).then(([requests, courses]) => {
        setState((prev) => (prev.key === teacherKey ? { ...prev, data: { ...prev.data, requests, courses } } : prev))
      })
    },
    [teacherKey],
  )

  const expelStudent = useCallback(
    async (courseId, enrollmentId) => {
      await teacherApi.updateEnrollment(enrollmentId, 'expelled')
      await loadCourseStudents(courseId, { force: true })
      void refreshCoursesList()
    },
    [loadCourseStudents, refreshCoursesList],
  )

  const restoreStudent = useCallback(
    async (courseId, enrollmentId) => {
      await teacherApi.updateEnrollment(enrollmentId, 'active')
      await loadCourseStudents(courseId, { force: true })
      void refreshCoursesList()
    },
    [loadCourseStudents, refreshCoursesList],
  )

  const reviewSubmission = useCallback(
    async (submissionId, payload) => {
      const updated = await teacherApi.reviewSubmission(submissionId, payload)
      // Сразу патчим список из ответа — вкладки/счётчики/карточка без ожидания refetch.
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        return {
          ...prev,
          data: {
            ...prev.data,
            submissions: prev.data.submissions.map((item) =>
              item.id === updated.id ? { ...item, ...updated } : item,
            ),
          },
        }
      })
      // Фоном подтянуть уведомления и полный список на случай расхождений.
      void Promise.all([
        teacherApi.getSubmissions(),
        teacherApi.getNotifications({ limit: 50 }),
      ])
        .then(([submissions, notificationsRes]) => {
          setState((prev) => {
            if (prev.key !== teacherKey) return prev
            return {
              ...prev,
              data: {
                ...prev.data,
                submissions,
                notifications: notificationsRes.items,
                unreadNotifications: notificationsRes.unread,
              },
            }
          })
        })
        .catch(() => {})
      return updated
    },
    [teacherKey],
  )

  const readNotifications = useCallback(async () => {
    if (!teacherKey) return
    setState((prev) => {
      if (prev.key !== teacherKey) return prev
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
      await teacherApi.readAllNotifications()
    } catch {
      // игнорируем сетевую ошибку отметки прочтения
    }
  }, [teacherKey])

  const readNotification = useCallback(
    async (id) => {
      if (!teacherKey || id == null) return
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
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
        await teacherApi.readNotification(id)
      } catch {
        // игнорируем сетевую ошибку отметки прочтения
      }
    },
    [teacherKey],
  )

  const applyNotification = useCallback(
    (item) => {
      if (!teacherKey || !item?.id) return
      setState((prev) => {
        if (prev.key !== teacherKey) return prev
        if (prev.data.notifications.some((n) => n.id === item.id)) return prev
        const notifications = [item, ...prev.data.notifications].slice(0, 50)
        const unreadNotifications = notifications.filter((n) => !n.read).length
        return { ...prev, data: { ...prev.data, notifications, unreadNotifications } }
      })
    },
    [teacherKey],
  )

  useRealtimeCabinet({
    enabled: Boolean(teacherKey),
    reload,
    applyNotification,
    acceptScopes: ['notifications', 'cabinet', 'review', 'courses', 'teacher'],
  })

  const value = useMemo(
    () => ({
      data,
      loading,
      error,
      reload,
      loadCourse,
      loadCourseStudents,
      createCourse,
      updateCourse,
      setCourseStatus,
      requestCourseUnblock,
      deleteCourse,
      addModule,
      renameModule,
      deleteModule,
      moveModule,
      addItem,
      updateItem,
      deleteItem,
      moveItem,
      uploadLessonVideo,
      removeLessonVideo,
      saveTest,
      acceptRequest,
      declineRequest,
      expelStudent,
      restoreStudent,
      reviewSubmission,
      readNotifications,
      readNotification,
    }),
    [
      data,
      loading,
      error,
      reload,
      loadCourse,
      loadCourseStudents,
      createCourse,
      updateCourse,
      setCourseStatus,
      requestCourseUnblock,
      deleteCourse,
      addModule,
      renameModule,
      deleteModule,
      moveModule,
      addItem,
      updateItem,
      deleteItem,
      moveItem,
      uploadLessonVideo,
      removeLessonVideo,
      saveTest,
      acceptRequest,
      declineRequest,
      expelStudent,
      restoreStudent,
      reviewSubmission,
      readNotifications,
      readNotification,
    ],
  )

  return <TeacherDataContext.Provider value={value}>{children}</TeacherDataContext.Provider>
}
