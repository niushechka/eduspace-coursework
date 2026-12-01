// Программы курсов: модули → элементы (уроки, тесты, домашние задания).
// Сейчас полностью описаны три курса, на которые записана демо-студентка.

const lesson = (title, minutes = 15) => ({ type: 'lesson', title, minutes })
const homework = (title) => ({ type: 'homework', title })
const test = (title) => ({ type: 'test', title })

/**
 * Присваивает идентификаторы: lesson-N (сквозная нумерация уроков),
 * test-M и hw-M, где M — номер модуля.
 */
function build(modules) {
  let lessonNo = 0
  return modules.map((module, index) => {
    const moduleNo = index + 1
    return {
      id: `m${moduleNo}`,
      number: moduleNo,
      short: module.title,
      title: `Модуль ${moduleNo}. ${module.title}`,
      items: module.items.map((item) => {
        if (item.type === 'lesson') {
          lessonNo += 1
          return { ...item, id: `lesson-${lessonNo}`, lessonNo, moduleNo }
        }
        return { ...item, id: `${item.type === 'test' ? 'test' : 'hw'}-${moduleNo}`, moduleNo }
      }),
    }
  })
}

export const curricula = {
  python: build([
    {
      title: 'Знакомство с Python',
      items: [
        lesson('Установка и первый запуск'),
        lesson('Переменные и типы данных'),
        lesson('Ввод и вывод'),
        lesson('Операторы и выражения'),
        homework('Практика: калькулятор'),
        test('Тест по модулю 1'),
      ],
    },
    {
      title: 'Коллекции',
      items: [
        lesson('Списки'),
        lesson('Кортежи и множества'),
        lesson('Словари'),
        homework('Практика: телефонная книга'),
        test('Тест по модулю 2'),
      ],
    },
    {
      title: 'Функции',
      items: [
        lesson('Объявление функций'),
        lesson('Аргументы и области видимости'),
        lesson('Рекурсия'),
        lesson('Лямбда-функции'),
        lesson('Декораторы'),
        test('Тест по модулю 3'),
      ],
    },
    {
      title: 'Файлы и исключения',
      items: [
        lesson('Чтение и запись файлов'),
        lesson('Формат JSON'),
        lesson('Работа с путями'),
        lesson('Исключения'),
        lesson('Контекстные менеджеры'),
        homework('Практика: анализ лог-файла'),
        test('Тест по модулю 4'),
      ],
    },
    {
      title: 'Объектно-ориентированное программирование',
      items: [
        lesson('Классы и объекты'),
        lesson('Методы и атрибуты'),
        lesson('Наследование'),
        lesson('Магические методы'),
        lesson('Полиморфизм'),
        lesson('Датаклассы'),
        homework('Практика: банковский счёт'),
        test('Тест по модулю 5'),
      ],
    },
    {
      title: 'Итоговый проект',
      items: [
        lesson('Модули и пакеты'),
        lesson('Виртуальные окружения'),
        lesson('Тестирование с pytest'),
        lesson('Стиль кода PEP 8'),
        lesson('Подготовка к итоговому проекту'),
        homework('Итоговый проект'),
        test('Итоговый тест'),
      ],
    },
  ]),

  sql: build([
    {
      title: 'Основы реляционных баз',
      items: [
        lesson('Что такое база данных'),
        lesson('Таблицы, строки и столбцы'),
        lesson('Первичные и внешние ключи'),
        lesson('Установка PostgreSQL'),
        lesson('Первые запросы SELECT'),
        test('Тест по модулю 1'),
      ],
    },
    {
      title: 'Выборка данных',
      items: [
        lesson('Фильтрация WHERE'),
        lesson('Сортировка и LIMIT'),
        lesson('Агрегатные функции'),
        lesson('Группировка GROUP BY'),
        lesson('Условие HAVING'),
        lesson('Функции для строк и дат'),
        homework('Практика: отчёт по продажам'),
        test('Тест по модулю 2'),
      ],
    },
    {
      title: 'Связи и объединения',
      items: [
        lesson('INNER JOIN'),
        lesson('LEFT и RIGHT JOIN'),
        lesson('Подзапросы'),
        lesson('Оконные функции'),
        lesson('Общие табличные выражения (CTE)'),
        lesson('Представления'),
        test('Тест по модулю 3'),
      ],
    },
    {
      title: 'Проектирование и оптимизация',
      items: [
        lesson('Нормализация'),
        lesson('Индексы'),
        lesson('Транзакции'),
        lesson('Планы запросов EXPLAIN'),
        lesson('Подготовка к итоговому проекту'),
        homework('Итоговый проект: интернет-магазин'),
        test('Итоговый тест'),
      ],
    },
  ]),

  ux: build([
    {
      title: 'Основы UX-исследований',
      items: [
        lesson('Что такое UX-исследование'),
        lesson('Количественные и качественные методы'),
        lesson('Формулировка гипотез'),
        lesson('Персоны и сегменты'),
        homework('Эссе «Персоны»'),
        test('Тест по модулю 1'),
      ],
    },
    {
      title: 'Интервью с пользователями',
      items: [
        lesson('Подготовка гайда интервью'),
        lesson('Рекрутинг респондентов'),
        lesson('Проведение интервью'),
        lesson('Расшифровка и кодирование'),
        lesson('Типичные ошибки интервьюера'),
        homework('Эссе «Интервью с пользователем»'),
        test('Тест по модулю 2'),
      ],
    },
    {
      title: 'Юзабилити-тестирование',
      items: [
        lesson('Сценарии и задачи'),
        lesson('Модерируемое тестирование'),
        lesson('Немодерируемое тестирование'),
        lesson('Метрики юзабилити: SUS и SEQ'),
        lesson('Отчёт по результатам'),
        test('Тест по модулю 3'),
      ],
    },
    {
      title: 'Анализ и синтез',
      items: [
        lesson('Аффинити-диаграммы'),
        lesson('Карта пути пользователя'),
        lesson('Приоритизация находок'),
        lesson('Презентация результатов команде'),
        test('Итоговый тест'),
      ],
    },
  ]),
}

export function getCurriculum(slug) {
  return curricula[slug]
}
