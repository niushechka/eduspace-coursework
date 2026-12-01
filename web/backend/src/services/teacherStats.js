// Пороги и расчёт успеваемости студентов (те же правила, что в кабинете преподавателя — utils/teacher.js).

/** Средний балл (шкала 10) ниже порога — студент отстаёт. */
export const LAGGING_AVG = 6
/** Средний балл (шкала 10) не ниже порога — отличник. */
export const EXCELLENT_AVG = 9

/** 'low' — отстаёт, 'top' — отличник, null — обычный результат или оценок нет. */
export function avgStatus(avg) {
  if (avg === null || avg === undefined) return null
  if (avg < LAGGING_AVG) return 'low'
  if (avg >= EXCELLENT_AVG) return 'top'
  return null
}

/** Доля набранного балла (0–1) или null, если работа не сдана. */
export function ratio(score, max) {
  if (score === null || score === undefined || !max) return null
  return Math.min(1, score / max)
}

/** Среднее по выполненным работам, нормированное к шкале 10; null — оценок нет. */
export function averageScore(ratios) {
  const list = ratios.filter((value) => value !== null && value !== undefined)
  if (list.length === 0) return null
  return (list.reduce((sum, value) => sum + value, 0) / list.length) * 10
}
