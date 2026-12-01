import { createContext, useContext, useMemo } from 'react'
import { useCatalog } from '../api/useCatalog'
import { useAdminData } from '../context/useAdminData'
import { useStudentData } from '../context/useStudentData'
import { useTeacherData } from '../context/useTeacherData'
import { buildIndex } from '../utils/cabinetSearch'
import { adminSources, studentSources, teacherSources } from '../utils/cabinetSearchSources'

// Индекс поиска по кабинету собирается на клиенте один раз в каркасе роли (Student/Teacher/AdminLayout)
// и раздаётся через контекст: им пользуются и поле в шапке, и страница /search.

export const CabinetSearchContext = createContext(null)

/** Индекс, который собрал каркас кабинета: массив записей или null вне кабинета. */
export function useCabinetSearchIndex() {
  return useContext(CabinetSearchContext)
}

export function useStudentSearchIndex() {
  const { data } = useStudentData()
  const { courses } = useCatalog()
  return useMemo(() => buildIndex('student', studentSources(data, courses)), [data, courses])
}

export function useTeacherSearchIndex() {
  const { data } = useTeacherData()
  return useMemo(() => buildIndex('teacher', teacherSources(data)), [data])
}

export function useAdminSearchIndex() {
  const { users, categories, courses } = useAdminData()
  return useMemo(
    () => buildIndex('admin', adminSources({ users, categories, courses })),
    [users, categories, courses],
  )
}
