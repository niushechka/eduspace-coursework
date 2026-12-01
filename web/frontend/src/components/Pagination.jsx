import Button from './Button'
import './Pagination.css'

/**
 * Номера страниц для показа: всегда первая и последняя, вокруг текущей — по одной,
 * пропуски — «…» (null). Например: 1 … 4 5 6 … 12. Не больше 7 элементов.
 */
function getPageItems(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, null, pages]
  if (page >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, null, page - 1, page, page + 1, null, pages]
}

/**
 * Общая постраничная навигация (каталог, админка): «Назад», номера с многоточием, «Вперёд».
 * При одной странице ничего не рисует.
 */
export default function Pagination({ page, pages, onChange, label = 'Пагинация', className = '' }) {
  if (pages <= 1) return null
  const items = getPageItems(page, pages)

  return (
    <nav className={`pagination ${className}`.trim()} aria-label={label}>
      <Button
        kind="secondary"
        size="sm"
        className="pagination__step"
        disabled={page <= 1}
        aria-label="Предыдущая страница"
        onClick={() => onChange(page - 1)}
      >
        Назад
      </Button>
      <ul className="pagination__list">
        {items.map((item, index) => (
          <li key={item ?? `gap-${index}`}>
            {item === null ? (
              <span className="pagination__gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                type="button"
                className={item === page ? 'pagination__page pagination__page--active' : 'pagination__page'}
                aria-current={item === page ? 'page' : undefined}
                aria-label={`Страница ${item}`}
                onClick={() => onChange(item)}
              >
                {item}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Button
        kind="secondary"
        size="sm"
        className="pagination__step"
        disabled={page >= pages}
        aria-label="Следующая страница"
        onClick={() => onChange(page + 1)}
      >
        Вперёд
      </Button>
    </nav>
  )
}
