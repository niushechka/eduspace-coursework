// Начальные данные EduSpace.
//   Всегда:           роли и категории курсов (справочники).
//   Демо-режим:       пользователи, курсы с уроками, тестами, домашними заданиями, записями и сертификатом.
//
// Демо-данные создаются, если NODE_ENV != production ИЛИ явно задан SEED_DEMO=true
// (в production-контейнере демо-пользователи с паролем «password» без флага НЕ создаются).
//
//   npm run seed                   -> prisma db seed (идемпотентно)
//   node prisma/seed.js --if-empty -> только если в БД ещё нет пользователей (так зовёт entrypoint)
import { pathToFileURL } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/services/password.js'

// Пароль всех демо-учёток (только для разработки!). Можно переопределить SEED_DEMO_PASSWORD.
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'password'

const ROLES = [
  { code: 'student', name: 'Студент' },
  { code: 'teacher', name: 'Преподаватель' },
  { code: 'admin', name: 'Администратор' },
]

const CATEGORIES = [
  { name: 'Программирование', description: 'Языки программирования, веб-разработка, алгоритмы' },
  { name: 'Аналитика', description: 'Работа с данными, SQL, визуализация' },
  { name: 'Дизайн', description: 'UX, UI, типографика, композиция, анимация' },
  { name: 'Языки', description: 'Иностранные языки для профессионального общения' },
]

// ---------------------------------------------------------------- Пользователи
// Три основные демо-учётки (admin / teacher / student) + вымышленные преподаватели и студенты.
const USERS = [
  { key: 'admin', role: 'admin', last: 'Смелов', first: 'Владимир', middle: 'Владиславович', email: 'vladimir.smelov@mail.ru' },
  { key: 'kantarovich', role: 'teacher', last: 'Кантарович', first: 'Виктория', middle: 'Сергеевна', email: 'viktoria.kantarovich@mail.ru', approved: true },
  { key: 'anna', role: 'student', last: 'Гуща', first: 'Анна', middle: 'Юрьевна', email: 'anna.guscha@mail.ru' },

  // Преподаватели других категорий (одобрены)
  { key: 'solovyov', role: 'teacher', last: 'Соловьёв', first: 'Артём', middle: 'Игоревич', email: 'artem.solovyov@mail.ru', approved: true },
  { key: 'lebedeva', role: 'teacher', last: 'Лебедева', first: 'Марина', middle: 'Павловна', email: 'marina.lebedeva@mail.ru', approved: true },
  { key: 'zaitsev', role: 'teacher', last: 'Зайцев', first: 'Роман', middle: 'Эдуардович', email: 'roman.zaitsev@mail.ru', approved: true },
  { key: 'frolova', role: 'teacher', last: 'Фролова', first: 'Елена', middle: 'Викторовна', email: 'elena.frolova@mail.ru', approved: true },
  // Преподаватель, ожидающий одобрения (чтобы администратору было что одобрять)
  { key: 'gromov', role: 'teacher', last: 'Громов', first: 'Сергей', middle: 'Олегович', email: 'sergey.gromov@mail.ru', approved: false },

  // Другие студенты
  { key: 'ivan', role: 'student', last: 'Крупкевич', first: 'Иван', middle: 'Андреевич', email: 'ivan.krupkevich@mail.ru' },
  { key: 'maria', role: 'student', last: 'Власова', first: 'Арина', middle: 'Сергеевна', email: 'arina.vlasova@mail.ru' },
  { key: 'pavel', role: 'student', last: 'Гончар', first: 'Александр', middle: 'Сергеевич', email: 'alexandr.gonchar@mail.ru' },
]

// ---------------------------------------------------------------- Курсы
// Все курсы категории «Дизайн» ведёт Кантарович В. С.; остальные — вымышленные преподаватели.
// Уровень и длительность в схеме БД не предусмотрены — они указаны в описании.
const COURSES = [
  // --- Дизайн (Кантарович Виктория Сергеевна)
  {
    key: 'ux', title: 'UX-исследования', cat: 'Дизайн', teacher: 'kantarovich', level: 'Средний', hours: 24,
    about: 'Как планировать и проводить интервью, юзабилити-тесты и превращать наблюдения в решения.',
    lessons: ['Зачем нужны UX-исследования', 'Планирование исследования', 'Интервью с пользователями', 'Юзабилити-тестирование', 'Анализ и выводы'],
  },
  {
    key: 'typo', title: 'Типографика и вёрстка', cat: 'Дизайн', teacher: 'kantarovich', level: 'Начальный', hours: 18,
    about: 'Основы типографики, модульные сетки и вёрстка читаемых текстов.',
    lessons: ['Анатомия шрифта', 'Гарнитуры и их сочетания', 'Сетки и модульные системы', 'Вёрстка текста'],
  },
  {
    key: 'ui', title: 'Основы UI-дизайна', cat: 'Дизайн', teacher: 'kantarovich', level: 'Начальный', hours: 30,
    about: 'Принципы проектирования интерфейсов: иерархия, компоненты, состояния и доступность.',
    lessons: ['Что такое UI и чем он отличается от UX', 'Визуальная иерархия', 'Компоненты и состояния', 'Доступность интерфейсов', 'Прототипирование'],
  },
  {
    key: 'figma', title: 'Дизайн-системы и Figma', cat: 'Дизайн', teacher: 'kantarovich', level: 'Продвинутый', hours: 36,
    about: 'Создание дизайн-системы в Figma: стили, компоненты, варианты и документация.',
    lessons: ['Интерфейс Figma и автолейаут', 'Стили и переменные', 'Компоненты и варианты', 'Библиотеки и документация'],
  },
  {
    key: 'composition', title: 'Композиция и цвет', cat: 'Дизайн', teacher: 'kantarovich', level: 'Начальный', hours: 20,
    about: 'Законы композиции, цветовые круги, контраст и гармония в графическом дизайне.',
    lessons: ['Основы композиции', 'Цветовой круг и схемы', 'Контраст и акценты', 'Цвет в интерфейсах'],
  },
  {
    key: 'motion', title: 'Мотион-дизайн', cat: 'Дизайн', teacher: 'kantarovich', level: 'Средний', hours: 28,
    about: 'Анимация в интерфейсах и графике: тайминг, easing и принципы мотион-дизайна.',
    lessons: ['Принципы анимации', 'Тайминг и easing', 'Микроанимации в интерфейсах', 'Экспорт и передача разработчикам'],
  },

  // --- Остальные категории (вымышленные преподаватели)
  {
    key: 'python', title: 'Основы Python', cat: 'Программирование', teacher: 'solovyov', level: 'Начальный', hours: 36,
    about: 'Первый язык программирования: от переменных до работы с файлами и функциями.',
    lessons: ['Знакомство с Python и установка', 'Переменные и типы данных', 'Условия и циклы', 'Функции', 'Списки и словари'],
  },
  {
    key: 'react', title: 'Веб-разработка на React', cat: 'Программирование', teacher: 'lebedeva', level: 'Средний', hours: 48,
    about: 'Компонентный подход, состояние, хуки и маршрутизация в современных React-приложениях.',
    lessons: ['Компоненты и JSX', 'Props и состояние', 'Хуки useState и useEffect', 'Маршрутизация', 'Работа с API'],
  },
  {
    key: 'sql', title: 'Базы данных и SQL', cat: 'Аналитика', teacher: 'zaitsev', level: 'Начальный', hours: 30,
    about: 'Реляционная модель, запросы SELECT, соединения таблиц и агрегация данных.',
    lessons: ['Реляционные базы данных', 'Запросы SELECT', 'Фильтрация и сортировка', 'JOIN: соединение таблиц', 'Группировка и агрегаты'],
  },
  {
    key: 'dataviz', title: 'Визуализация данных', cat: 'Аналитика', teacher: 'zaitsev', level: 'Средний', hours: 20,
    about: 'Выбор типа диаграммы, дашборды и честное представление данных.',
    lessons: ['Типы диаграмм', 'Цвет и композиция графиков', 'Дашборды'],
  },
  {
    key: 'english', title: 'Английский для IT', cat: 'Языки', teacher: 'frolova', level: 'Средний', hours: 60,
    about: 'Профессиональная лексика, переписка и собеседования на английском для IT-специалистов.',
    lessons: ['IT vocabulary', 'Email и деловая переписка', 'Daily stand-up', 'Technical interview'],
  },
  {
    key: 'algo', title: 'Алгоритмы и структуры данных', cat: 'Программирование', teacher: 'solovyov', level: 'Продвинутый', hours: 52,
    about: 'Сложность алгоритмов, сортировки, деревья и графы.',
    lessons: ['Оценка сложности (O-нотация)', 'Сортировки', 'Деревья', 'Графы и обход'],
  },
]

// ---------------------------------------------------------------- Тесты
// Вопрос: [текст, тип, [[вариант, верно?], ...]]
const TESTS = {
  ux: {
    title: 'Тест: Методы UX-исследований', description: 'Проверка знаний по планированию и методам исследований.',
    timeLimitMin: 20, maxAttempts: 3, passingScore: 60,
    questions: [
      ['Какой метод относится к качественным исследованиям?', 'single', [['Глубинное интервью', true], ['A/B-тест', false], ['Веб-аналитика', false]]],
      ['Сколько пользователей в среднем выявляют большинство проблем юзабилити в одном раунде теста?', 'single', [['5', true], ['50', false], ['500', false]]],
      ['Какие из пунктов относятся к хорошим вопросам интервью?', 'multiple', [['Открытые вопросы', true], ['Вопросы о прошлом опыте', true], ['Наводящие вопросы', false], ['Вопросы с ответом «да/нет»', false]]],
      ['Что фиксирует карта эмпатии?', 'single', [['Что пользователь говорит, думает, делает и чувствует', true], ['Структуру базы данных', false]]],
    ],
  },
  typo: {
    title: 'Тест: Основы типографики', description: 'Термины и правила набора текста.',
    timeLimitMin: 15, maxAttempts: 2, passingScore: 60,
    questions: [
      ['Как называется расстояние между строками?', 'single', [['Интерлиньяж', true], ['Трекинг', false], ['Кернинг', false]]],
      ['Какие гарнитуры относятся к рубленым (sans-serif)?', 'multiple', [['Helvetica', true], ['Arial', true], ['Times New Roman', false]]],
      ['Оптимальная длина строки для чтения — примерно:', 'single', [['45–75 знаков', true], ['120–150 знаков', false], ['20 знаков', false]]],
    ],
  },
  ui: {
    title: 'Тест: Принципы UI-дизайна', description: 'Иерархия, компоненты и доступность.',
    timeLimitMin: 15, maxAttempts: 3, passingScore: 70,
    questions: [
      ['Минимальный рекомендуемый контраст обычного текста по WCAG AA:', 'single', [['4.5 : 1', true], ['2 : 1', false], ['10 : 1', false]]],
      ['Что такое состояния компонента?', 'single', [['Hover, focus, disabled, error и т. д.', true], ['Страны, где используется продукт', false]]],
      ['Что помогает выстроить визуальную иерархию?', 'multiple', [['Размер', true], ['Контраст', true], ['Случайное расположение', false]]],
    ],
  },
  composition: {
    title: 'Тест: Композиция и цвет', description: 'Цветовые схемы и законы композиции.',
    timeLimitMin: 15, maxAttempts: 2, passingScore: 60,
    questions: [
      ['Какие цвета являются комплементарными?', 'single', [['Лежащие напротив друг друга на круге', true], ['Соседние на круге', false]]],
      ['Какие из схем относятся к цветовым гармониям?', 'multiple', [['Триада', true], ['Аналогичная', true], ['Случайная', false]]],
      ['Правило третей — это:', 'single', [['Деление кадра сеткой 3×3 для размещения акцентов', true], ['Правило использования трёх шрифтов', false]]],
    ],
  },
  python: {
    title: 'Тест: Переменные и типы данных', description: 'Проверка знаний по первым урокам курса.',
    timeLimitMin: 20, maxAttempts: 3, passingScore: 60,
    questions: [
      ['Какой тип у значения 3.14?', 'single', [['int', false], ['float', true], ['str', false]]],
      ['Какая функция выводит текст на экран?', 'single', [['print()', true], ['echo()', false], ['write()', false]]],
      ['Какие из перечисленных — изменяемые типы?', 'multiple', [['list', true], ['dict', true], ['tuple', false], ['str', false]]],
    ],
  },
  sql: {
    title: 'Тест: Основы SQL', description: 'Запросы SELECT и фильтрация.',
    timeLimitMin: 15, maxAttempts: 3, passingScore: 60,
    questions: [
      ['Какое ключевое слово фильтрует строки?', 'single', [['WHERE', true], ['ORDER BY', false], ['GROUP BY', false]]],
      ['Какие команды относятся к DML?', 'multiple', [['INSERT', true], ['UPDATE', true], ['CREATE', false]]],
      ['Какой JOIN вернёт только совпадающие строки?', 'single', [['INNER JOIN', true], ['LEFT JOIN', false]]],
    ],
  },
}

// Домашние задания: [название, описание, максимальный балл]
const HOMEWORKS = {
  ux: [
    ['План UX-исследования', 'Составьте план исследования для мобильного приложения доставки еды: цели, методы, выборка.', 100],
    ['Гайд для интервью', 'Подготовьте гайд для глубинного интервью (10–12 вопросов) и проведите одно пробное интервью.', 100],
  ],
  typo: [['Типографский плакат', 'Сверстайте плакат с тремя уровнями иерархии, используя не более двух гарнитур.', 100]],
  ui: [['Экран входа', 'Спроектируйте экран входа с учётом состояний полей (default, focus, error) и доступности.', 100]],
  figma: [['Мини дизайн-система', 'Соберите в Figma набор из кнопки, поля ввода и карточки с вариантами и стилями.', 100]],
  composition: [['Цветовая палитра', 'Подберите палитру из 5 цветов для бренда и проверьте контраст пар текст/фон.', 50]],
  python: [['Калькулятор на Python', 'Напишите консольный калькулятор для четырёх арифметических операций.', 100]],
}

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)
const daysAhead = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000)

/** Демо-данные разрешены вне production, а в production — только при SEED_DEMO=true. */
export function isDemoAllowed(env = process.env) {
  return env.NODE_ENV !== 'production' || env.SEED_DEMO === 'true'
}

export async function runSeed(prisma, { log = console.log, demo = isDemoAllowed() } = {}) {
  // --- Справочники (идемпотентно)
  const roles = {}
  for (const r of ROLES) {
    roles[r.code] = await prisma.role.upsert({ where: { code: r.code }, update: { name: r.name }, create: r })
  }
  const categories = {}
  for (const c of CATEGORIES) {
    categories[c.name] = await prisma.category.upsert({ where: { name: c.name }, update: {}, create: c })
  }
  log('Роли и категории курсов созданы.')

  if (!demo) {
    log('Демо-пользователи и демо-курсы пропущены (production без SEED_DEMO=true).')
    return
  }

  // --- Пользователи (идемпотентно, существующие не трогаем)
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const users = {}
  for (const u of USERS) {
    users[u.key] =
      (await prisma.user.findUnique({ where: { email: u.email } })) ??
      (await prisma.user.create({
        data: {
          roleId: roles[u.role].id,
          email: u.email,
          passwordHash,
          lastName: u.last,
          firstName: u.first,
          middleName: u.middle,
          teacherApproved: u.approved ?? false,
        },
      }))
  }

  // --- Курсы и всё, что к ним относится (только пока курсов нет)
  if ((await prisma.course.count()) === 0) {
    const courses = {}
    for (const c of COURSES) {
      courses[c.key] = await prisma.course.create({
        data: {
          categoryId: categories[c.cat].id,
          teacherId: users[c.teacher].id,
          title: c.title,
          description: `${c.about}\n\nУровень: ${c.level}. Длительность: ${c.hours} ч.`,
          lessons: {
            create: c.lessons.map((title, i) => ({
              title,
              orderIndex: i + 1,
              content: `Материал урока «${title}» курса «${c.title}».\n\nВ уроке разбираются ключевые понятия темы и приводятся примеры для самостоятельной практики.`,
            })),
          },
        },
        include: { lessons: { orderBy: { orderIndex: 'asc' } } },
      })
    }

    // Тесты с вопросами и вариантами ответов
    const tests = {}
    for (const [key, t] of Object.entries(TESTS)) {
      tests[key] = await prisma.test.create({
        data: {
          courseId: courses[key].id,
          title: t.title,
          description: t.description,
          timeLimitMin: t.timeLimitMin,
          maxAttempts: t.maxAttempts,
          passingScore: t.passingScore,
          orderIndex: 1,
          questions: {
            create: t.questions.map(([text, questionType, options], qi) => ({
              text,
              questionType,
              points: 1,
              orderIndex: qi + 1,
              options: { create: options.map(([optText, isCorrect], oi) => ({ text: optText, isCorrect, orderIndex: oi + 1 })) },
            })),
          },
        },
        include: { questions: { orderBy: { orderIndex: 'asc' }, include: { options: { orderBy: { orderIndex: 'asc' } } } } },
      })
    }

    // Домашние задания
    const homeworks = {}
    for (const [key, list] of Object.entries(HOMEWORKS)) {
      homeworks[key] = []
      for (const [i, [title, description, maxScore]] of list.entries()) {
        homeworks[key].push(
          await prisma.homework.create({
            data: { courseId: courses[key].id, title, description, maxScore, orderIndex: i + 1, deadline: daysAhead(7 * (i + 1)) },
          }),
        )
      }
    }

    // Записи на курсы
    const enroll = (course, student, status) =>
      prisma.enrollment.create({ data: { courseId: courses[course].id, studentId: users[student].id, status } })

    const anna = {}
    for (const [course, status] of [
      ['ux', 'active'],
      ['typo', 'active'],
      ['ui', 'active'],
      ['figma', 'pending'],
      ['composition', 'completed'], // курс завершён — выдан сертификат
      ['python', 'active'],
      ['sql', 'completed'], // второй сертификат
      ['english', 'pending'],
    ]) {
      anna[course] = await enroll(course, 'anna', status)
    }
    for (const [course, student, status] of [
      ['ux', 'ivan', 'active'],
      ['ux', 'maria', 'active'],
      ['ux', 'pavel', 'pending'],
      ['typo', 'maria', 'active'],
      ['ui', 'ivan', 'active'],
      ['ui', 'pavel', 'active'],
      ['motion', 'maria', 'active'],
      ['python', 'ivan', 'active'],
      ['react', 'maria', 'active'],
    ]) {
      await enroll(course, student, status)
    }

    // Сертификаты за завершённые курсы
    await prisma.certificate.create({ data: { enrollmentId: anna.composition.id, number: 'ES-2026-000001', issuedAt: daysAgo(3) } })
    await prisma.certificate.create({ data: { enrollmentId: anna.sql.id, number: 'ES-2026-000002', issuedAt: daysAgo(12) } })

    // Прогресс по урокам
    const progress = (course, student, count, days) =>
      Promise.all(
        courses[course].lessons.slice(0, count).map((lesson) =>
          prisma.lessonProgress.create({ data: { lessonId: lesson.id, studentId: users[student].id, completedAt: daysAgo(days) } }),
        ),
      )
    await progress('ux', 'anna', 3, 5)
    await progress('typo', 'anna', 2, 4)
    await progress('ui', 'anna', 1, 2)
    await progress('composition', 'anna', courses.composition.lessons.length, 6)
    await progress('sql', 'anna', courses.sql.lessons.length, 14)
    await progress('python', 'anna', 2, 8)
    await progress('ux', 'ivan', 2, 3)
    await progress('ux', 'maria', 1, 2)

    // Попытка теста по UX: верно 3 вопроса из 4 (75 %)
    const uxTest = tests.ux
    const attempt = await prisma.testAttempt.create({
      data: {
        testId: uxTest.id, studentId: users.anna.id, attemptNumber: 1,
        startedAt: daysAgo(4), finishedAt: new Date(daysAgo(4).getTime() + 12 * 60_000), score: 75, status: 'finished',
      },
    })
    const picks = [
      [0, 0], // Глубинное интервью — верно
      [1, 0], // 5 — верно
      [2, 0], [2, 1], // открытые вопросы, вопросы о прошлом опыте — верно
      [3, 1], // ошибка: выбран неверный вариант
    ]
    await prisma.attemptAnswer.createMany({
      data: picks.map(([qi, oi]) => ({
        attemptId: attempt.id,
        questionId: uxTest.questions[qi].id,
        optionId: uxTest.questions[qi].options[oi].id,
      })),
    })
    // Результат по тесту «Композиция и цвет» (курс завершён)
    await prisma.testAttempt.create({
      data: {
        testId: tests.composition.id, studentId: users.anna.id, attemptNumber: 1,
        startedAt: daysAgo(7), finishedAt: new Date(daysAgo(7).getTime() + 9 * 60_000), score: 100, status: 'finished',
      },
    })

    // Отправленные домашние работы
    const submit = (hw, student, data) =>
      prisma.submission.create({ data: { homeworkId: homeworks[hw[0]][hw[1]].id, studentId: users[student].id, ...data } })
    await submit(['ux', 0], 'anna', {
      content: 'План исследования: цели, 6 респондентов, метод — глубинное интервью, критерии успеха.',
      status: 'graded', grade: 90, teacherComment: 'Хороший план. Добавьте критерии отбора респондентов.',
      submittedAt: daysAgo(6), gradedAt: daysAgo(5),
    })
    await submit(['ux', 1], 'anna', {
      content: 'Гайд из 11 вопросов и расшифровка пробного интервью.', status: 'submitted', submittedAt: daysAgo(1),
    })
    await submit(['typo', 0], 'anna', {
      content: 'Плакат в формате A3, две гарнитуры, три уровня иерархии.', status: 'submitted', submittedAt: daysAgo(2),
    })
    await submit(['composition', 0], 'anna', {
      content: 'Палитра из 5 цветов, проверка контраста пройдена для всех пар.',
      status: 'graded', grade: 50, teacherComment: 'Отлично!', submittedAt: daysAgo(9), gradedAt: daysAgo(8),
    })
    await submit(['ux', 0], 'ivan', {
      content: 'Первая версия плана исследования.', status: 'needs_revision', grade: 40,
      teacherComment: 'Не описана выборка, доработайте.', submittedAt: daysAgo(3), gradedAt: daysAgo(2),
    })
    await submit(['ui', 0], 'ivan', { content: 'Макет экрана входа во Figma.', status: 'submitted', submittedAt: daysAgo(1) })
    await submit(['typo', 0], 'maria', { content: 'Плакат с афишей концерта.', status: 'submitted', submittedAt: daysAgo(1) })
    log('Курсы, уроки, тесты, домашние задания, записи и сертификаты созданы.')
  } else {
    log('Курсы уже существуют — демо-контент не пересоздаётся.')
  }

  log('')
  log(`Демо-учётки (пароль у всех: ${DEMO_PASSWORD} — только для разработки):`)
  log('  студент        anna.guscha@mail.ru               Гуща Анна Юрьевна')
  log('  преподаватель  viktoria.kantarovich@mail.ru      Кантарович Виктория Сергеевна (одобрена, курсы по дизайну)')
  log('  администратор  vladimir.smelov@mail.ru           Смелов Владимир Владиславович')
  log('  на проверке    sergey.gromov@mail.ru             преподаватель, status: pending')
}

// ---- запуск из командной строки
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient()
  try {
    if (process.argv.includes('--if-empty') && (await prisma.user.count()) > 0) {
      console.log('[seed] В БД уже есть пользователи — сид пропущен.')
    } else {
      await runSeed(prisma)
    }
  } catch (err) {
    console.error('[seed] Ошибка:', err)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}
