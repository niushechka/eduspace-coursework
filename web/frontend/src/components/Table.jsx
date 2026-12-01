import './Table.css'

/**
 * Таблица в стиле макета. columns — заголовки (пустой заголовок — колонка действий),
 * rows — массив строк, каждая строка — массив ячеек (JSX или текст).
 */
export default function Table({ columns, rows, caption }) {
  return (
    <div className="table-wrap">
      <table className="table">
        {caption && <caption className="visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col, index) => (
              <th key={index} scope="col" className="table__head">
                {col || <span className="visually-hidden">Действия</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="table__row">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="table__cell">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
