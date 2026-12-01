import { useMemo, useReducer } from 'react'
import { createInitialStudentData, initialNotifications } from '../data/student'
import { itemKey } from '../utils/learning'
import { StudentDataContext } from './StudentDataContext'

// Состояние обучения хранится в памяти. TODO: заменить на API, когда появится бэкенд.
function reducer(state, action) {
  switch (action.type) {
    case 'request-enrollment':
      return { ...state, enrollments: { ...state.enrollments, [action.slug]: 'pending' } }

    case 'cancel-enrollment': {
      const enrollments = { ...state.enrollments }
      delete enrollments[action.slug]
      return { ...state, enrollments }
    }

    case 'mark-lesson-done': {
      const key = itemKey(action.slug, action.lessonId)
      if (state.done[key]) return state
      return {
        ...state,
        done: { ...state.done, [key]: true },
        weeklyLessons: state.weeklyLessons + 1,
      }
    }

    case 'finish-attempt': {
      const key = itemKey(action.slug, action.testId)
      const list = state.attempts[key] ?? []
      return {
        ...state,
        attempts: { ...state.attempts, [key]: [...list, action.attempt] },
        done: action.attempt.passed ? { ...state.done, [key]: true } : state.done,
      }
    }

    case 'submit-homework': {
      const key = itemKey(action.slug, action.hwId)
      const list = (state.submissions[key] ?? []).map((item) =>
        item.status === 'review' ? { ...item, status: 'replaced' } : item,
      )
      return {
        ...state,
        submissions: { ...state.submissions, [key]: [...list, action.submission] },
      }
    }

    case 'read-notifications':
      return {
        ...state,
        notifications: state.notifications.map((item) => ({ ...item, read: true })),
      }

    default:
      return state
  }
}

export default function StudentDataProvider({ children }) {
  const [data, dispatch] = useReducer(reducer, undefined, () => ({
    ...createInitialStudentData(),
    notifications: initialNotifications,
  }))

  const value = useMemo(
    () => ({
      data,
      requestEnrollment: (slug) => dispatch({ type: 'request-enrollment', slug }),
      cancelEnrollment: (slug) => dispatch({ type: 'cancel-enrollment', slug }),
      markLessonDone: (slug, lessonId) => dispatch({ type: 'mark-lesson-done', slug, lessonId }),
      finishAttempt: (slug, testId, attempt) =>
        dispatch({ type: 'finish-attempt', slug, testId, attempt }),
      readNotifications: () => dispatch({ type: 'read-notifications' }),
      submitHomework: (slug, hwId, submission) =>
        dispatch({ type: 'submit-homework', slug, hwId, submission }),
    }),
    [data],
  )

  return <StudentDataContext.Provider value={value}>{children}</StudentDataContext.Provider>
}
