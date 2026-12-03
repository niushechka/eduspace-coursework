/** Длительность курса в часах: поле durationHours или сумма durationMin уроков. */

/** Минуты уроков → часы для каталога (округление вверх, минимум 1 при ненулевой сумме). */
export function hoursFromLessonMinutes(totalMinutes) {
  const minutes = Number(totalMinutes) || 0
  if (minutes <= 0) return 0
  return Math.max(1, Math.ceil(minutes / 60))
}

/**
 * Итоговые часы карточки курса.
 * Явно заданные durationHours важнее суммы уроков (демо-сид задаёт «маркетинговые» часы).
 */
export function resolveCourseHours(durationHours, lessonMinutesSum = 0) {
  const stored = Number(durationHours) || 0
  if (stored > 0) return stored
  return hoursFromLessonMinutes(lessonMinutesSum)
}

/** Сумма durationMin всех уроков курса. */
export async function sumLessonMinutes(prisma, courseId) {
  const agg = await prisma.lesson.aggregate({
    where: { courseId },
    _sum: { durationMin: true },
  })
  return agg._sum.durationMin ?? 0
}

/**
 * Если у курса durationHours = 0, записывает часы из суммы уроков.
 * Не затирает уже заданную длительность (сид / ручное поле).
 */
export async function fillCourseHoursFromLessons(prisma, courseId) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, durationHours: true },
  })
  if (!course || course.durationHours > 0) return course?.durationHours ?? 0
  const hours = hoursFromLessonMinutes(await sumLessonMinutes(prisma, courseId))
  if (hours <= 0) return 0
  await prisma.course.update({ where: { id: courseId }, data: { durationHours: hours } })
  return hours
}
