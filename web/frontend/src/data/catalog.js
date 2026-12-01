// Каталог курсов (моковые данные). Позже заменится запросами к API.

export const categories = ['Программирование', 'Аналитика', 'Дизайн', 'Языки']

export const levels = ['Начальный', 'Средний', 'Продвинутый']

export const durations = [
  { value: 'short', label: 'до 20 ч', test: (hours) => hours <= 20 },
  { value: 'medium', label: '20–40 ч', test: (hours) => hours > 20 && hours <= 40 },
  { value: 'long', label: '40+ ч', test: (hours) => hours > 40 },
]

export const sortOptions = [
  { value: 'popular', label: 'Сначала популярные' },
  { value: 'title', label: 'По названию' },
  { value: 'hours', label: 'Сначала короткие' },
]

export const courses = [
  { id: 1, slug: 'python', title: 'Основы Python', coverLabel: 'Python', cover: 0, category: 'Программирование', teacher: 'Сергей Волков', lessons: 28, hours: 36, level: 'Начальный', students: 1240 },
  { id: 2, slug: 'react', title: 'Веб-разработка на React', coverLabel: 'React', cover: 1, category: 'Программирование', teacher: 'Мария Орлова', lessons: 34, hours: 48, level: 'Средний', students: 860 },
  { id: 3, slug: 'sql', title: 'Базы данных и SQL', coverLabel: 'SQL', cover: 2, category: 'Аналитика', teacher: 'Илья Петров', lessons: 22, hours: 30, level: 'Начальный', students: 990 },
  { id: 4, slug: 'ux', title: 'UX-исследования', coverLabel: 'UX-исследования', cover: 3, category: 'Дизайн', teacher: 'Виктория Кантарович', lessons: 18, hours: 24, level: 'Средний', students: 410 },
  { id: 5, slug: 'english', title: 'Английский для IT', coverLabel: 'Английский', cover: 4, category: 'Языки', teacher: 'Анна Миллер', lessons: 40, hours: 60, level: 'Средний', students: 1530 },
  { id: 6, slug: 'algo', title: 'Алгоритмы и структуры данных', coverLabel: 'Алгоритмы', cover: 5, category: 'Программирование', teacher: 'Сергей Волков', lessons: 30, hours: 52, level: 'Продвинутый', students: 520 },
  { id: 7, slug: 'dataviz', title: 'Визуализация данных', coverLabel: 'Визуализация', cover: 2, category: 'Аналитика', teacher: 'Илья Петров', lessons: 16, hours: 20, level: 'Средний', students: 300 },
  { id: 9, slug: 'ui', title: 'Основы UI-дизайна', coverLabel: 'UI-дизайн', cover: 4, category: 'Дизайн', teacher: 'Виктория Кантарович', lessons: 20, hours: 28, level: 'Начальный', students: 640 },
  { id: 8, slug: 'typo', title: 'Типографика и вёрстка', coverLabel: 'Типографика', cover: 1, category: 'Дизайн', teacher: 'Виктория Кантарович', lessons: 14, hours: 18, level: 'Начальный', students: 270 },
]

export function getCourse(slug) {
  return courses.find((course) => course.slug === slug)
}
