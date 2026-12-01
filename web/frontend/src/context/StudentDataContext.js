import { createContext } from 'react'

/** Контекст обучения студента: { data, requestEnrollment, cancelEnrollment, markLessonDone, unmarkLessonDone, finishAttempt, submitHomework } */
export const StudentDataContext = createContext(null)
