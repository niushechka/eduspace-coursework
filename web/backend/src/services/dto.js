// Представление курсов для API (общие поля каталога, кабинета преподавателя и администратора).
import { fullName } from './names.js'

export const LEVELS = ['Начальный', 'Средний', 'Продвинутый']

export const COURSE_STATUS_LABEL = { draft: 'Черновик', published: 'Опубликован', blocked: 'Заблокирован' }
/** Блокировка важнее черновика/публикации (как courseStatus в UI администратора). */
export const displayStatus = (course) => (course.isBlocked ? 'blocked' : course.status)

export const teacherName = (t) => [t.firstName, t.lastName].join(' ')

/** Заявка преподавателя на разблокировку курса (админ получает teacherId). */
export const toUnblockRequestDto = (r, { includeTeacherId = false } = {}) =>
  r
    ? {
        id: r.id,
        message: r.message ?? '',
        status: r.status,
        createdAt: r.createdAt,
        ...(includeTeacherId ? { teacherId: r.teacherId } : {}),
      }
    : null

const translit = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
/** Адрес категории из названия: «Финансы и учёт» → «finansy-i-uchet». */
export const slugify = (text) =>
  text.toLowerCase().split('').map((c) => translit[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export const courseInclude = {
  category: true,
  teacher: true,
  _count: { select: { lessons: true, enrollments: { where: { status: { in: ['active', 'completed'] } } } } },
}

/** Карточка курса: общий вид для каталога. Нужен include: courseInclude. */
export function toCourseDto(course) {
  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description,
    level: course.level,
    hours: course.durationHours,
    cover: course.cover,
    status: displayStatus(course),
    category: { id: course.category.id, name: course.category.name },
    teacher: { id: course.teacher.id, name: teacherName(course.teacher), fullName: fullName(course.teacher) },
    lessonsCount: course._count.lessons,
    studentsCount: course._count.enrollments,
  }
}
