// Источники данных для индекса поиска по кабинету (см. cabinetSearch.js): по одному на роль.
import { courses as mockCourses } from '../data/catalog'
import { people } from '../data/teacherData'
import { courseItems } from './teacher'
import { enrolledCourses, flatItems, itemPath } from './learning'

const byQuery = (path, text) => `${path}?q=${encodeURIComponent(text)}`

/** Студент: курсы каталога (API/кэш), уроки, тесты и ДЗ курсов, на которые он записан. */
export function studentSources(data, catalogCourses) {
  const list = catalogCourses.length > 0 ? catalogCourses : mockCourses
  const enrolled = new Set(enrolledCourses(data).map((course) => course.slug))

  return {
    courses: list.map((course) => ({
      id: String(course.id),
      title: course.title,
      category: course.category,
      teacher: course.teacher,
      level: course.level,
      hours: course.hours,
      to: enrolled.has(course.slug) ? `/courses/${course.slug}` : byQuery('/catalog', course.title),
    })),
    items: enrolledCourses(data).flatMap((course) =>
      flatItems(course.slug).map((item) => ({
        id: `${course.slug}/${item.id}`,
        type: item.type,
        title: item.title,
        course: course.title,
        to: itemPath(course.slug, item),
      })),
    ),
  }
}

/** Преподаватель: свои курсы, их уроки/тесты/ДЗ и студенты. */
export function teacherSources(data) {
  const seen = new Map()
  for (const course of data.courses) {
    for (const member of data.enrollments[course.id] ?? []) {
      const names = seen.get(member.studentId) ?? []
      names.push(course.title)
      seen.set(member.studentId, names)
    }
  }

  return {
    courses: data.courses.map((course) => ({
      id: course.id,
      title: course.title,
      category: course.category,
      to: `/teacher/courses/${course.id}`,
    })),
    items: data.courses.flatMap((course) =>
      courseItems(course).map((item) => ({
        id: `${course.id}/${item.id}`,
        type: item.type,
        title: item.title,
        course: course.title,
        to: `/teacher/courses/${course.id}`,
      })),
    ),
    people: [...seen].map(([studentId, titles]) => ({
      id: studentId,
      title: people[studentId]?.name ?? studentId,
      hint: `Студент · ${titles.join(', ')}`,
      keywords: `студент ${people[studentId]?.email ?? ''}`,
      to: '/teacher/students',
    })),
  }
}

/** Администратор: пользователи, категории, курсы и их уроки. */
export function adminSources({ users, categories, courses }) {
  const categoryName = Object.fromEntries(categories.map((item) => [item.id, item.name]))
  const roleLabel = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' }
  const teacherName = Object.fromEntries(users.map((item) => [item.id, item.name]))

  return {
    courses: courses.map((course) => ({
      id: course.id,
      title: course.title,
      category: categoryName[course.categoryId],
      teacher: teacherName[course.teacherId],
      to: '/admin/courses',
    })),
    categories: categories.map((category) => ({
      id: category.id,
      title: category.name,
      hint: category.description || 'Категория курсов',
      to: '/admin/categories',
    })),
    items: courses.flatMap((course) =>
      course.modules.flatMap((module) =>
        module.lessons.map((lesson) => ({
          id: `${course.id}/${lesson.id}`,
          type: 'lesson',
          title: lesson.title,
          course: course.title,
          to: '/admin/courses',
        })),
      ),
    ),
    people: users.map((user) => ({
      id: user.id,
      title: user.name,
      hint: `${roleLabel[user.role] ?? 'Пользователь'} · ${user.email}`,
      keywords: `${user.email} пользователь`,
      to: byQuery('/admin/users', user.name),
    })),
  }
}
