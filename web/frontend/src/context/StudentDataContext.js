import { createContext } from 'react'

/** Контекст обучения студента: { data, requestEnrollment, cancelEnrollment, markLessonDone, finishAttempt, submitHomework } */
export const StudentDataContext = createContext(null)
