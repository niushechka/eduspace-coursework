// Проверки доступа к ресурсам: владение курсом, запись студента на курс.
import { forbidden, notFound } from '../errors.js'
import { ACTIVE_ENROLLMENT } from './curriculum.js'

/** Курс по id для преподавателя (только свой) или администратора (любой). Чужой курс — 404. */
export async function requireManagedCourse(prisma, user, courseId, args = {}) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, ...(user.role === 'teacher' ? { teacherId: user.id } : {}) },
    ...args,
  })
  if (!course) throw notFound('Курс не найден')
  return course
}

/** Запись студента на курс с доступом к материалам (active/completed), курс не заблокирован. */
export async function requireStudentEnrollment(prisma, studentId, courseId) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId } },
    include: { course: { select: { id: true, title: true, teacherId: true, isBlocked: true } } },
  })
  if (!enrollment || !ACTIVE_ENROLLMENT.includes(enrollment.status)) {
    throw forbidden('Вы не записаны на этот курс', 'NOT_ENROLLED')
  }
  if (enrollment.course.isBlocked) throw forbidden('Курс заблокирован администратором', 'COURSE_BLOCKED')
  return enrollment
}

/** Доступ к ресурсу курса для роли: студент — записанный, преподаватель — владелец, админ — любой. */
export async function requireCourseAccess(prisma, user, course) {
  if (user.role === 'admin') return
  if (user.role === 'teacher') {
    if (course.teacherId !== user.id) throw notFound()
    return
  }
  await requireStudentEnrollment(prisma, user.id, course.id)
}
