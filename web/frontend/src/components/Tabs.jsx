import { NavLink } from 'react-router-dom'
import './Tabs.css'

/**
 * Вкладки. У элемента есть `to` — вкладка-ссылка (отдельный маршрут),
 * иначе — кнопка, переключающая состояние через onChange.
 */
export default function Tabs({ items, active, onChange, label = 'Разделы' }) {
  return (
    <nav className="tabs" aria-label={label}>
      {items.map((item) =>
        item.to ? (
          <NavLink key={item.key} to={item.to} end className="tabs__tab">
            {item.label}
          </NavLink>
        ) : (
          <button
            key={item.key}
            type="button"
            className={item.key === active ? 'tabs__tab active' : 'tabs__tab'}
            aria-current={item.key === active ? 'page' : undefined}
            onClick={() => onChange?.(item.key)}
          >
            {item.label}
          </button>
        ),
      )}
    </nav>
  )
}
