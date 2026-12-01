// Справочник фильтров и сортировки каталога курсов (соответствует параметрам API /api/courses).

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
