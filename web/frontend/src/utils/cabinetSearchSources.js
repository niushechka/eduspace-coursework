// Источники данных для индекса поиска по кабинету (см. cabinetSearch.js): по одному на роль.
import { itemPath } from './learning'
import { courseItems } from './teacher'

const byQuery = (path, text) => `${path}?q=${encodeURIComponent(text)}`

/** Студент: курсы каталога (API), уроки, тесты и ДЗ курсов, на которые он записан. */
export function studentSources(data, catalogCourses = []) {
  const enrolledCourses = (data.courses ?? []).filter((entry) => entry.enrollment?.uiStatus === 'enrolled')
  const enrolledIds = new Set(enrolledCourses.map((entry) => entry.course.id))

  const items = enrolledCourses.flatMap((entry) => {
    const detail = data.courseDetails?.[entry.course.id]
    if (!detail?.modules) return []
    return detail.modules.flatMap((mod) =>
      (mod.items ?? []).map((item) => ({
        id: `${entry.course.id}/${item.type}/${item.id}`,
        type: item.type,
        title: item.title,
        course: entry.course.title,
        to: itemPath(entry.course.id, item),
      })),
    )
  })

  return {
    courses: catalogCourses.map((course) => ({
      id: String(course.id),
      title: course.title,
      category: course.category,
      teacher: course.teacher,
      level: course.level,
      hours: course.hours,
      to: enrolledIds.has(course.id) ? `/courses/${course.id}` : byQuery('/catalog', course.title),
    })),
    items,
  }
}

/** Преподаватель: свои курсы, их уроки/тесты/ДЗ и студенты. */
export function teacherSources(data) {
  const courses = data.courses ?? []
  const seen = new Map()
  for (const course of courses) {
    const members = data.courseStudents?.[course.id]?.items ?? []
    for (const member of members) {
      const existing = seen.get(member.studentId) ?? { name: member.name, email: member.email, titles: [] }
      existing.titles.push(course.title)
      seen.set(member.studentId, existing)
    }
  }

  return {
    courses: courses.map((course) => ({
      id: String(course.id),
      title: course.title,
      category: course.category,
      to: `/teacher/courses/${course.id}`,
    })),
    items: courses.flatMap((course) => {
      const detail = data.courseDetails?.[course.id] ?? course
      return courseItems(detail).map((item) => ({
        id: `${course.id}/${item.type}/${item.id}`,
        type: item.type,
        title: item.title,
        course: course.title,
        to: `/teacher/courses/${course.id}`,
      }))
    }),
    people: [...seen].map(([studentId, info]) => ({
      id: String(studentId),
      title: info.name,
      hint: `Студент — ${info.titles.join(', ')}`,
      keywords: `студент ${info.email ?? ''}`,
      to: `/teacher/students/${studentId}`,
    })),
  }
}

/** Администратор: пользователи, категории, курсы и их уроки. */
export function adminSources({ users = [], categories = [], courses = [] }) {
  const roleLabel = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' }

  return {
    courses: courses.map((course) => ({
      id: String(course.id),
      title: course.title,
      category: course.categoryName ?? course.category?.name ?? '',
      teacher: course.teacherName ?? course.teacher?.name ?? '',
      to: byQuery('/admin/courses', course.title),
    })),
    categories: categories.map((category) => ({
      id: String(category.id),
      title: category.name,
      hint: category.description || 'Категория курсов',
      to: '/admin/categories',
    })),
    items: courses.flatMap((course) =>
      (course.modules ?? []).flatMap((module) =>
        (module.lessons ?? []).map((lesson) => ({
          id: `${course.id}/${lesson.id}`,
          type: 'lesson',
          title: lesson.title,
          course: course.title,
          // фильтр на странице курсов — по названию курса
          to: byQuery('/admin/courses', course.title),
        })),
      ),
    ),
    people: users.map((user) => ({
      id: String(user.id),
      title: user.name,
      hint: `${roleLabel[user.role] ?? 'Пользователь'} — ${user.email}`,
      keywords: `${user.email} пользователь`,
      to: byQuery('/admin/users', user.name),
    })),
  }
}
