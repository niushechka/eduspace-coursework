// Демо-учётка администратора и моковые данные кабинета администратора.
// TODO: заменить на запросы к API (users, categories, courses, lessons), когда появится бэкенд.
import { courses as catalogCourses } from './catalog'
import { curricula } from './curricula'
import { initialTeacherCourses } from './teacherData'

export const ADMIN_EMAIL = 'vladimir.smelov@mail.ru'
export const ADMIN_PASSWORD = 'password'

export const adminUser = {
  id: 'u-vladimir',
  role: 'admin',
  firstName: 'Владимир',
  lastName: 'Смелов',
  middleName: 'Владиславович',
  email: ADMIN_EMAIL,
  phone: '+7 903 415-62-08',
  about: 'Администратор платформы EduSpace.',
  since: 'с января 2024',
}

/* ---------- Роли и статусы ---------- */

export const roleMeta = {
  student: { label: 'Студент', tone: 'neutral' },
  teacher: { label: 'Преподаватель', tone: 'flame' },
  admin: { label: 'Администратор', tone: 'dark' },
}

export const roleOptions = ['student', 'teacher', 'admin']

/* ---------- Пользователи ---------- */

// approval: 'approved' | 'pending' — роль teacher без одобрения доступа не даёт (схема БД).
const user = (id, name, email, role, registeredAt, extra = {}) => ({
  id,
  name,
  email,
  role,
  registeredAt,
  isBlocked: false,
  approval: 'approved',
  ...extra,
})

export const initialUsers = [
  user('u-vladimir', 'Смелов Владимир Владиславович', ADMIN_EMAIL, 'admin', '2024-01-10'),

  user('u-viktoria', 'Кантарович Виктория Сергеевна', 'viktoria.kantarovich@mail.ru', 'teacher', '2024-03-04'),
  user('u-volkov', 'Волков Сергей Андреевич', 'sergey.volkov@eduspace.ru', 'teacher', '2024-02-12'),
  user('u-orlova', 'Орлова Мария Сергеевна', 'maria.orlova@eduspace.ru', 'teacher', '2024-04-19'),
  user('u-petrov', 'Петров Илья Николаевич', 'ilya.petrov@eduspace.ru', 'teacher', '2024-03-27'),
  user('u-miller', 'Миллер Анна Викторовна', 'anna.miller@eduspace.ru', 'teacher', '2024-06-03'),
  user('u-kravets', 'Кравец Елена Павловна', 'e.kravets@eduspace.ru', 'teacher', '2024-06-15'),
  user('u-laptev', 'Лаптев Виктор Игоревич', 'viktor.laptev@gmail.com', 'teacher', '2025-09-30'),

  user('u-t-ivanova', 'Иванова Светлана Андреевна', 'svetlana.ivanova@mail.ru', 'teacher', '2026-11-28', {
    approval: 'pending',
    about: 'Преподаю маркетинг и аналитику в вузе 8 лет, веду авторский курс по performance-маркетингу.',
  }),
  user('u-t-belyaev', 'Беляев Артём Константинович', 'artem.belyaev@yandex.ru', 'teacher', '2026-11-27', {
    approval: 'pending',
    about: 'Senior-разработчик, хочу вести курс по Go и микросервисам для начинающих.',
  }),
  user('u-t-sorokina', 'Сорокина Ирина Валерьевна', 'irina.sorokina@gmail.com', 'teacher', '2026-11-30', {
    approval: 'pending',
    about: 'Преподаватель немецкого языка, сертификат Goethe-Zertifikat C2. Готовлю курс «Немецкий для IT».',
  }),

  user('u-anna', 'Гуща Анна Юрьевна', 'anna.guscha@mail.ru', 'student', '2025-09-12'),
  user('u-s2', 'Базака Роман Сергеевич', 'roman.bazaka@mail.ru', 'student', '2025-10-03'),
  user('u-s3', 'Власова Арина Сергеевна', 'arina.vlasova@mail.ru', 'student', '2025-10-21'),
  user('u-s4', 'Володько Артем Алексеевич', 'artem.volodko@mail.ru', 'student', '2025-11-08'),
  user('u-s5', 'Гаврилина Елизавета Викторовна', 'elizaveta.gavrilina@mail.ru', 'student', '2025-12-02'),
  user('u-s6', 'Галай Андрей Сергеевич', 'andrey.galay@mail.ru', 'student', '2026-02-02', { isBlocked: true }),
  user('u-s7', 'Гончар Александр Сергеевич', 'alexandr.gonchar@mail.ru', 'student', '2026-02-17'),
  user('u-s8', 'Гулевич Никита Максимович', 'nikita.gulevich@mail.ru', 'student', '2026-11-28'),
  user('u-s9', 'Захаро Евгений Сергеевич', 'evgeniy.zakharo@mail.ru', 'student', '2026-03-05'),
  user('u-s10', 'Петрович Анастасия Владимировна', 'anastasia.petrovich@mail.ru', 'student', '2026-03-22'),
  user('u-s11', 'Ковганов Максим Витальевич', 'maxim.kovganov@mail.ru', 'student', '2026-04-09'),
  user('u-s12', 'Шункевич Дарья Александровна', 'darya.shunkevich@mail.ru', 'student', '2026-04-30'),
  user('u-s13', 'Новожилов Егор Русланович', 'egor.novozhilov@mail.ru', 'student', '2026-05-14'),
  user('u-s14', 'Крупкевич Иван Андреевич', 'ivan.krupkevich@mail.ru', 'student', '2026-05-29'),
  user('u-s15', 'Мойсеёнок Денис Сергеевич', 'denis.moiseenok@mail.ru', 'student', '2026-06-11'),
  user('u-s16', 'Куницкий Глеб Валерьевич', 'gleb.kunitskiy@mail.ru', 'student', '2026-06-25'),
  user('u-s17', 'Месич Максим Олегович', 'maxim.mesich@mail.ru', 'student', '2026-07-08'),
  user('u-s18', 'Позин Семён Сергеевич', 'semyon.pozin@mail.ru', 'student', '2026-07-19'),
  user('u-s19', 'Радюк Иван Васильевич', 'ivan.radyuk@mail.ru', 'student', '2026-08-02'),
  user('u-s20', 'Тивончик Андрей Васильевич', 'andrey.tivonchik@mail.ru', 'student', '2026-08-16'),
  user('u-s21', 'Санюк Иван Дмитриевич', 'ivan.sanyuk@mail.ru', 'student', '2026-08-27'),
  user('u-s22', 'Шершнёв Глеб Андреевич', 'gleb.shershnev@mail.ru', 'student', '2026-09-04'),
  user('u-s23', 'Щекотович Ян Олегович', 'yan.schekotovich@mail.ru', 'student', '2026-09-18'),
  user('u-s24', 'Гаврилина Елизавета Андреевна', 'elizaveta.gavrilina2@mail.ru', 'student', '2026-10-01'),
  user('u-s25', 'Гулевич Никита Андреевич', 'nikita.gulevich2@mail.ru', 'student', '2026-10-14', { isBlocked: true }),
  user('u-s26', 'Петрович Анастасия Игоревна', 'anastasia.petrovich2@mail.ru', 'student', '2026-10-29'),
  user('u-s27', 'Куницкий Глеб Максимович', 'gleb.kunitskiy2@mail.ru', 'student', '2026-11-12'),
  user('u-s28', 'Шункевич Дарья Игоревна', 'darya.shunkevich2@mail.ru', 'student', '2026-11-25'),
]

/* ---------- Категории ---------- */

export const initialCategories = [
  { id: 'programming', name: 'Программирование', slug: 'programming', description: 'Языки, веб-разработка, алгоритмы и инженерные практики.' },
  { id: 'analytics', name: 'Аналитика', slug: 'analytics', description: 'Базы данных, SQL, работа с данными и их визуализация.' },
  { id: 'design', name: 'Дизайн', slug: 'design', description: 'UX и UI, типографика, композиция и дизайн-системы.' },
  { id: 'languages', name: 'Языки', slug: 'languages', description: 'Иностранные языки для работы и профессионального роста.' },
  { id: 'management', name: 'Менеджмент', slug: 'management', description: 'Управление проектами, командами и продуктом.' },
  { id: 'marketing', name: 'Маркетинг', slug: 'marketing', description: '' },
]

const categoryByName = {
  Программирование: 'programming',
  Аналитика: 'analytics',
  Дизайн: 'design',
  Языки: 'languages',
}

/* ---------- Курсы и уроки ---------- */

const lessonsOf = (modules) =>
  modules
    .map((module) => ({
      id: module.id,
      title: module.title,
      lessons: module.items
        .filter((item) => item.type === 'lesson')
        .map((item) => ({ id: item.id, title: item.title, isBlocked: false, reason: '' })),
      tests: module.items.filter((item) => item.type === 'test').length,
      homework: module.items.filter((item) => item.type === 'homework').length,
    }))
    .filter((module) => module.lessons.length > 0 || module.tests > 0 || module.homework > 0)

const fromCurriculum = (slug) =>
  lessonsOf(curricula[slug].map((module) => ({ id: `${slug}-${module.id}`, title: module.short, items: module.items.map((item) => ({ ...item, id: `${slug}-${item.id}` })) })))

const fromTeacher = (courseId) =>
  lessonsOf(initialTeacherCourses.find((course) => course.id === courseId).modules)

/** Короткая программа для курсов без подробных данных: [[модуль, [уроки…]]…]. */
const outline = (slug, parts) =>
  parts.map(([title, lessons], moduleIndex) => ({
    id: `${slug}-g${moduleIndex + 1}`,
    title,
    lessons: lessons.map((lesson, index) => ({
      id: `${slug}-g${moduleIndex + 1}-l${index + 1}`,
      title: lesson,
      isBlocked: false,
      reason: '',
    })),
    tests: 1,
    homework: 1,
  }))

const structures = {
  python: fromCurriculum('python'),
  sql: fromCurriculum('sql'),
  ux: fromTeacher('ux'),
  typo: fromTeacher('typo'),
  ui: fromTeacher('ui'),
  figma: fromTeacher('figma'),
  color: fromTeacher('color'),
  react: outline('react', [
    ['Основы React', ['Компоненты и JSX', 'Props и состояние', 'События и формы']],
    ['Хуки', ['useState и useEffect', 'useMemo и useCallback', 'Собственные хуки']],
    ['Маршрутизация и данные', ['React Router', 'Работа с API', 'Обработка ошибок']],
  ]),
  english: outline('english', [
    ['Рабочая лексика', ['Stand-up и планирование', 'Описание задач', 'Code review на английском']],
    ['Письменная коммуникация', ['Деловая переписка', 'Документация', 'Резюме и cover letter']],
  ]),
  algo: outline('algo', [
    ['Сложность алгоритмов', ['O-нотация', 'Анализ циклов и рекурсии']],
    ['Структуры данных', ['Массивы и списки', 'Стеки и очереди', 'Деревья', 'Хеш-таблицы']],
    ['Графы', ['Обход в ширину и глубину', 'Кратчайшие пути']],
  ]),
  dataviz: outline('dataviz', [
    ['Принципы визуализации', ['Выбор типа графика', 'Цвет и подписи']],
    ['Дашборды', ['Структура дашборда', 'Интерактивность', 'Публикация отчёта']],
  ]),
  crypto: outline('crypto', [
    ['Быстрый старт', ['Как заработать за 3 дня', 'Секретные сигналы', 'Закрытый чат']],
  ]),
  pm: outline('pm', [
    ['Основы управления проектами', ['Жизненный цикл проекта', 'Цели и scope', 'Риски']],
    ['Работа с командой', ['Роли и ответственность', 'Ретроспективы']],
  ]),
}

// id, slug структуры, название, категория, преподаватель, студенты, статус, обложка, жалобы
const course = (id, structure, title, categoryId, teacherId, students, extra = {}) => ({
  id,
  title,
  categoryId,
  teacherId,
  students,
  cover: 0,
  status: 'published',
  isBlocked: false,
  reason: '',
  complaints: 0,
  complaintNote: '',
  modules: structures[structure],
  ...extra,
})

const teacherIdByName = {
  'Сергей Волков': 'u-volkov',
  'Мария Орлова': 'u-orlova',
  'Илья Петров': 'u-petrov',
  'Виктория Кантарович': 'u-viktoria',
  'Анна Миллер': 'u-miller',
}

const bySlug = Object.fromEntries(catalogCourses.map((item) => [item.slug, item]))
const fromCatalog = (slug, extra) => {
  const item = bySlug[slug]
  return course(`c-${slug}`, slug, item.title, categoryByName[item.category], teacherIdByName[item.teacher], item.students, {
    cover: item.cover,
    ...extra,
  })
}

export const initialCourses = [
  fromCatalog('python'),
  fromCatalog('react'),
  fromCatalog('sql'),
  fromCatalog('ux'),
  fromCatalog('english'),
  fromCatalog('algo'),
  fromCatalog('dataviz', { complaints: 2, complaintNote: 'Жалобы: 2 · устаревшие скриншоты в уроке «Интерактивность»' }),
  fromCatalog('ui'),
  fromCatalog('typo'),
  course('c-figma', 'figma', 'Дизайн-системы и Figma', 'design', 'u-viktoria', 0, { cover: 2, status: 'draft' }),
  course('c-color', 'color', 'Композиция и цвет', 'design', 'u-viktoria', 2, {
    cover: 0,
    isBlocked: true,
    reason: 'Жалоба на материалы модуля 2: в примерах использованы работы без указания авторства.',
    complaints: 1,
  }),
  course('c-pm', 'pm', 'Управление проектами', 'management', 'u-kravets', 214, { cover: 3 }),
  course('c-crypto', 'crypto', 'Криптотрейдинг за 3 дня', 'management', 'u-laptev', 6, {
    cover: 5,
    complaints: 14,
    complaintNote: 'Жалобы: 14 · реклама сторонних услуг',
  }),
]
