// Временные данные для главной страницы. Позже заменятся запросами к API.

export const categoryTiles = [
  { title: 'Программирование', count: '64 курса', tone: 'blue' },
  { title: 'Дизайн', count: '31 курс', tone: 'oat' },
  { title: 'Аналитика', count: '28 курсов', tone: 'flame' },
  { title: 'Языки', count: '40 курсов', tone: 'truffle' },
]

export const stats = [
  { value: '12 400', label: 'студентов учатся сейчас' },
  { value: '240', label: 'курсов в 9 категориях' },
  { value: '86', label: 'преподавателей-практиков' },
  { value: '3 150', label: 'выданных сертификатов' },
]

// slug совпадает с seed (стабильнее числовых id, которые меняются при пересидировании)
export const popularCourses = [
  {
    id: 'python',
    slug: 'python',
    title: 'Основы Python',
    coverLabel: 'Python',
    cover: 0,
    teacher: 'Сергей Волков',
    lessons: 28,
    hours: 36,
    level: 'Начальный',
    students: 1240,
  },
  {
    id: 'react',
    slug: 'react',
    title: 'Веб-разработка на React',
    coverLabel: 'React',
    cover: 1,
    teacher: 'Мария Орлова',
    lessons: 34,
    hours: 48,
    level: 'Средний',
    students: 860,
  },
  {
    id: 'sql',
    slug: 'sql',
    title: 'Базы данных и SQL',
    coverLabel: 'SQL',
    cover: 2,
    teacher: 'Илья Петров',
    lessons: 22,
    hours: 30,
    level: 'Начальный',
    students: 990,
  },
  {
    id: 'ux',
    slug: 'ux',
    title: 'UX-исследования',
    coverLabel: 'UX-исследования',
    cover: 3,
    teacher: 'Виктория Кантарович',
    lessons: 18,
    hours: 24,
    level: 'Средний',
    students: 410,
  },
]

export const learningSteps = [
  { title: 'Подайте заявку', text: 'Преподаватель одобряет запись на курс.' },
  {
    title: 'Проходите уроки',
    text: 'Прогресс сохраняется, следующий модуль открывается по порядку.',
  },
  {
    title: 'Сдавайте тесты и ДЗ',
    text: 'Тесты с таймером и попытками, работы с оценкой и комментарием.',
  },
  { title: 'Получите сертификат', text: 'PDF с уникальным номером в личном профиле.' },
]

export const principles = [
  {
    title: 'Проверка людьми',
    text: 'Домашние работы оценивает преподаватель курса, а не автоматика. Комментарий приходит вместе с баллом.',
    tone: 'blue',
  },
  {
    title: 'Честные тесты',
    text: 'Время и число попыток ограничены. После завершения виден разбор каждой ошибки.',
    tone: 'flame',
  },
  {
    title: 'Порядок обучения',
    text: 'Следующий модуль открывается после предыдущего. Прогресс виден на каждой странице курса.',
    tone: 'truffle',
  },
  {
    title: 'Проверяемые сертификаты',
    text: 'Сертификат содержит уникальный номер, по которому его можно проверить на сайте.',
    tone: 'abyss',
  },
]
