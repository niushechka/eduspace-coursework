import BasePagination from '../Pagination'
import './admin.css'

/** Постраничная навигация админки: «Показаны 1–10 из 40» + общий компонент Pagination. */
export default function Pagination({ page, pageSize, total, onChange, label = 'Страницы списка' }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)

  return (
    <div className="pager">
      <span className="pager__info" role="status">
        Показаны {from}–{to} из {total}
      </span>
      <BasePagination page={page} pages={pages} onChange={onChange} label={label} />
    </div>
  )
}
