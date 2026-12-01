// Моковые данные демо-студента. Позже заменятся запросами к API.
import { curricula } from './curricula'
import { getHomeworkDef } from './homework'

export const DEMO_EMAIL = 'anna.guscha@mail.ru'
export const DEMO_PASSWORD = 'password'

export const demoUser = {
  id: 'u-anna',
  role: 'student',
  firstName: 'Анна',
  lastName: 'Гуща',
  middleName: 'Юрьевна',
  email: DEMO_EMAIL,
  phone: '+7 916 204-18-77',
  about: 'Студентка 3 курса, изучаю бэкенд-разработку и UX-исследования.',
  since: 'с сентября 2025',
}

export const initialNotifications = [
  { id: 1, text: 'Преподаватель проверил ДЗ «Калькулятор»: 9 из 10', when: 'Сегодня, 10:12', read: false },
  { id: 2, text: 'Открыт тест по модулю 2 «Коллекции»', when: 'Вчера, 19:40', read: false },
  { id: 3, text: 'Срок сдачи ДЗ «Телефонная книга» истекает через 2 дня', when: 'Вчера, 09:00', read: false },
]

export const deadlines = [
  { title: 'ДЗ «Телефонная книга»', course: 'Основы Python', when: 'через 2 дня', tone: 'flame', to: '/courses/python/homework/hw-2' },
  { title: 'Тест по модулю 2', course: 'Основы Python', when: '1 декабря', tone: 'neutral', to: '/courses/python/tests/test-2' },
  { title: 'Эссе «Интервью с пользователем»', course: 'UX-исследования', when: 'просрочено', tone: 'truffle', to: '/courses/ux/homework/hw-2' },
]

export const recentGrades = [
  { title: 'ДЗ «Калькулятор»', score: '9 / 10', note: 'Хорошая структура, добавьте обработку деления на ноль.', tone: 'blue' },
  { title: 'Тест «Типы данных»', score: '8 / 10', note: 'Попытка 1 из 3', tone: 'blue' },
  { title: 'Эссе «Персоны»', score: '—', note: 'Отправлено на доработку', tone: 'truffle' },
]

/** Реестр выданных сертификатов (для публичной проверки). */
export const certificateRegistry = [
  { number: 'LK-2026-00417', course: 'sql', courseTitle: 'Базы данных и SQL', student: 'Гуща Анна Юрьевна', teacher: 'Илья Петров', date: '14 ноября 2026', score: 92, mine: true },
  { number: 'LK-2026-00388', course: 'python', courseTitle: 'Основы Python', student: 'Гончар Александр Сергеевич', teacher: 'Сергей Волков', date: '2 ноября 2026', score: 88, mine: false },
  { number: 'LK-2026-00352', course: 'ux', courseTitle: 'UX-исследования', student: 'Власова Арина Сергеевна', teacher: 'Виктория Кантарович', date: '19 октября 2026', score: 95, mine: false },
]

const teacherName = 'Сергей Волков'

/** Начальное состояние обучения студента. */
export function createInitialStudentData() {
  const done = {}
  const attempts = {}
  const submissions = {}

  // SQL пройден полностью: все элементы засчитаны
  for (const module of curricula.sql) {
    for (const item of module.items) {
      done[`sql/${item.id}`] = true
      if (item.type === 'test') {
        attempts[`sql/${item.id}`] = [
          { n: 1, correct: 9, total: 10, durationSec: 940, finishedAt: '10 ноября, 19:02', passed: true },
        ]
      }
      if (item.type === 'homework') {
        submissions[`sql/${item.id}`] = [
          {
            n: 1,
            sentAt: '8 ноября, 20:15',
            status: 'accepted',
            grade: Math.round(getHomeworkDef('sql', item.id).max * 0.9),
            files: [{ name: 'solution.sql', size: 5200 }],
            comment: '',
            teacher: 'Илья Петров',
            feedback: 'Запросы аккуратные и закомментированы. Принято.',
          },
        ]
      }
    }
  }

  // Python: модуль 1 пройден, во втором пройден один урок
  for (const id of ['lesson-1', 'lesson-2', 'lesson-3', 'lesson-4', 'hw-1', 'test-1', 'lesson-5']) {
    done[`python/${id}`] = true
  }
  attempts['python/test-1'] = [
    { n: 1, correct: 8, total: 10, durationSec: 810, finishedAt: '12 ноября, 20:30', passed: true },
  ]
  attempts['python/test-2'] = [
    {
      n: 1,
      correct: 5,
      total: 10,
      durationSec: 1085,
      finishedAt: '27 ноября, 21:12',
      passed: false,
      answers: [1, 0, 2, 1, 0, 0, 0, 3, 0, 3],
    },
  ]
  submissions['python/hw-1'] = [
    {
      n: 1,
      sentAt: '15 ноября, 18:22',
      status: 'accepted',
      grade: 9,
      files: [{ name: 'calculator.py', size: 2100 }],
      comment: '',
      teacher: teacherName,
      feedback: 'Хорошая структура, добавьте обработку деления на ноль.',
    },
  ]
  submissions['python/hw-2'] = [
    {
      n: 1,
      sentAt: '25 ноября, 21:05',
      status: 'rework',
      grade: 5,
      files: [{ name: 'phonebook.py', size: 2900 }],
      comment: '',
      teacher: teacherName,
      feedback:
        'Поиск работает только при точном совпадении регистра. И контакты не сохраняются после перезапуска — добавьте запись в файл.',
    },
    {
      n: 2,
      sentAt: '28 ноября, 18:40',
      status: 'review',
      grade: null,
      files: [{ name: 'phonebook.py', size: 3300 }],
      comment: 'Добавила сохранение в JSON и поиск без учёта регистра.',
      teacher: teacherName,
      feedback: '',
    },
  ]

  // UX: первый модуль пройден (кроме домашнего задания)
  for (const id of ['lesson-1', 'lesson-2', 'lesson-3', 'lesson-4', 'test-1']) {
    done[`ux/${id}`] = true
  }
  attempts['ux/test-1'] = [
    { n: 1, correct: 7, total: 10, durationSec: 1020, finishedAt: '18 ноября, 17:45', passed: true },
  ]
  submissions['ux/hw-1'] = [
    {
      n: 1,
      sentAt: '22 ноября, 12:30',
      status: 'rework',
      grade: null,
      files: [{ name: 'personas.pdf', size: 480000 }],
      comment: '',
      teacher: 'Виктория Кантарович',
      feedback: 'Персоны получились слишком общими. Добавьте данные из интервью и конкретные барьеры.',
    },
  ]

  return {
    enrollments: { python: 'enrolled', sql: 'enrolled', ux: 'enrolled', algo: 'pending' },
    done,
    attempts,
    submissions,
    weeklyLessons: 5,
  }
}
