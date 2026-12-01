import { useMemo, useReducer } from 'react'
import {
  initialEnrollments,
  initialRequests,
  initialSubmissions,
  initialTeacherCourses,
  initialTeacherNotifications,
} from '../data/teacherData'
import { nowLabel } from '../utils/format'
import { createInitialGrades, uid } from '../utils/teacher'
import { TeacherDataContext } from './TeacherDataContext'

// Состояние кабинета преподавателя хранится в памяти. TODO: заменить на API, когда появится бэкенд.

function createInitialState() {
  return {
    courses: initialTeacherCourses,
    enrollments: initialEnrollments,
    requests: initialRequests,
    submissions: initialSubmissions,
    grades: createInitialGrades(initialTeacherCourses),
    notifications: initialTeacherNotifications,
  }
}

/** Сдвигает элемент массива на шаг dir (−1 вверх, +1 вниз). */
function move(list, index, dir) {
  const target = index + dir
  if (index < 0 || target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

const mapCourse = (state, courseId, fn) => ({
  ...state,
  courses: state.courses.map((course) => (course.id === courseId ? fn(course) : course)),
})

const mapModule = (course, moduleId, fn) => ({
  ...course,
  modules: course.modules.map((module) => (module.id === moduleId ? fn(module) : module)),
})

const defaultItems = {
  lesson: { title: 'Новый урок', minutes: 15, content: '' },
  test: {
    title: 'Новый тест',
    timeLimitMin: 20,
    maxAttempts: 3,
    passScore: 1,
    showExplanations: true,
    questions: [],
  },
  homework: { title: 'Новое домашнее задание', description: '', due: '', max: 10 },
}

function reducer(state, action) {
  switch (action.type) {
    case 'create-course':
      return { ...state, courses: [...state.courses, action.course], enrollments: { ...state.enrollments, [action.course.id]: [] } }

    case 'update-course':
      return mapCourse(state, action.courseId, (course) => ({ ...course, ...action.patch }))

    case 'add-module':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: [...course.modules, { id: action.id, title: 'Новый модуль', items: [] }],
      }))

    case 'rename-module':
      return mapCourse(state, action.courseId, (course) =>
        mapModule(course, action.moduleId, (module) => ({ ...module, title: action.title })),
      )

    case 'delete-module':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: course.modules.filter((module) => module.id !== action.moduleId),
      }))

    case 'move-module':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: move(
          course.modules,
          course.modules.findIndex((module) => module.id === action.moduleId),
          action.dir,
        ),
      }))

    case 'add-item':
      return mapCourse(state, action.courseId, (course) =>
        mapModule(course, action.moduleId, (module) => ({
          ...module,
          items: [...module.items, { id: action.id, type: action.itemType, ...defaultItems[action.itemType] }],
        })),
      )

    case 'update-item':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: course.modules.map((module) => ({
          ...module,
          items: module.items.map((item) => (item.id === action.itemId ? { ...item, ...action.patch } : item)),
        })),
      }))

    case 'delete-item':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: course.modules.map((module) => ({
          ...module,
          items: module.items.filter((item) => item.id !== action.itemId),
        })),
      }))

    case 'move-item':
      return mapCourse(state, action.courseId, (course) => ({
        ...course,
        modules: course.modules.map((module) => {
          const index = module.items.findIndex((item) => item.id === action.itemId)
          return index < 0 ? module : { ...module, items: move(module.items, index, action.dir) }
        }),
      }))

    case 'accept-request': {
      const request = state.requests.find((item) => item.id === action.requestId)
      if (!request) return state
      const list = state.enrollments[request.courseId] ?? []
      const enrolled = list.some((member) => member.studentId === request.studentId)
      const member = {
        studentId: request.studentId,
        progress: 0,
        lastActive: 'только что',
        joined: action.when,
        status: 'active',
      }
      return {
        ...state,
        requests: state.requests.filter((item) => item.id !== action.requestId),
        enrollments: {
          ...state.enrollments,
          [request.courseId]: enrolled
            ? list.map((m) => (m.studentId === request.studentId ? { ...m, status: 'active' } : m))
            : [...list, member],
        },
      }
    }

    case 'decline-request':
      return { ...state, requests: state.requests.filter((item) => item.id !== action.requestId) }

    case 'set-member-status':
      return {
        ...state,
        enrollments: {
          ...state.enrollments,
          [action.courseId]: (state.enrollments[action.courseId] ?? []).map((member) =>
            member.studentId === action.studentId ? { ...member, status: action.status } : member,
          ),
        },
      }

    case 'review-submission': {
      const target = state.submissions.find((item) => item.id === action.submissionId)
      if (!target) return state
      const submissions = state.submissions.map((item) =>
        item.id === action.submissionId
          ? { ...item, status: action.status, grade: action.grade, feedback: action.feedback, reviewedAt: action.when }
          : item,
      )
      // принятая работа попадает в журнал, возвращённая на доработку — убирается из него
      const courseGrades = { ...(state.grades[target.courseId] ?? {}) }
      const row = { ...(courseGrades[target.studentId] ?? {}) }
      if (action.status === 'accepted') row[target.hwId] = action.grade
      else delete row[target.hwId]
      courseGrades[target.studentId] = row
      return { ...state, submissions, grades: { ...state.grades, [target.courseId]: courseGrades } }
    }

    case 'read-notifications':
      return { ...state, notifications: state.notifications.map((item) => ({ ...item, read: true })) }

    default:
      return state
  }
}

export default function TeacherDataProvider({ children }) {
  const [data, dispatch] = useReducer(reducer, undefined, createInitialState)

  const value = useMemo(
    () => ({
      data,
      createCourse: (values) => {
        const id = uid('course')
        dispatch({
          type: 'create-course',
          course: {
            id,
            title: values.title.trim(),
            category: values.category,
            description: values.description.trim(),
            status: 'draft',
            cover: data.courses.length % 6,
            modules: [],
          },
        })
        return id
      },
      updateCourse: (courseId, patch) => dispatch({ type: 'update-course', courseId, patch }),
      setCourseStatus: (courseId, status) =>
        dispatch({ type: 'update-course', courseId, patch: { status } }),
      addModule: (courseId) => {
        const id = uid('m')
        dispatch({ type: 'add-module', courseId, id })
        return id
      },
      renameModule: (courseId, moduleId, title) =>
        dispatch({ type: 'rename-module', courseId, moduleId, title }),
      deleteModule: (courseId, moduleId) => dispatch({ type: 'delete-module', courseId, moduleId }),
      moveModule: (courseId, moduleId, dir) => dispatch({ type: 'move-module', courseId, moduleId, dir }),
      addItem: (courseId, moduleId, itemType) => {
        const id = uid(itemType)
        dispatch({ type: 'add-item', courseId, moduleId, itemType, id })
        return id
      },
      updateItem: (courseId, itemId, patch) => dispatch({ type: 'update-item', courseId, itemId, patch }),
      deleteItem: (courseId, itemId) => dispatch({ type: 'delete-item', courseId, itemId }),
      moveItem: (courseId, itemId, dir) => dispatch({ type: 'move-item', courseId, itemId, dir }),
      acceptRequest: (requestId) =>
        dispatch({ type: 'accept-request', requestId, when: nowLabel() }),
      declineRequest: (requestId) => dispatch({ type: 'decline-request', requestId }),
      expelStudent: (courseId, studentId) =>
        dispatch({ type: 'set-member-status', courseId, studentId, status: 'expelled' }),
      restoreStudent: (courseId, studentId) =>
        dispatch({ type: 'set-member-status', courseId, studentId, status: 'active' }),
      reviewSubmission: (submissionId, { status, grade, feedback }) =>
        dispatch({ type: 'review-submission', submissionId, status, grade, feedback, when: nowLabel() }),
      readNotifications: () => dispatch({ type: 'read-notifications' }),
    }),
    [data],
  )

  return <TeacherDataContext.Provider value={value}>{children}</TeacherDataContext.Provider>
}
