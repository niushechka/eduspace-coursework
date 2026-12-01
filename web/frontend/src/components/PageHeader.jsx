import './PageHeader.css'

/** Заголовок страницы с подзаголовком и действиями справа. */
export default function PageHeader({ title, sub, right }) {
  return (
    <div className="page-header">
      <div className="page-header__text">
        <h1 className="page-header__title">{title}</h1>
        {sub && <p className="page-header__sub">{sub}</p>}
      </div>
      {right && <div className="page-header__actions">{right}</div>}
    </div>
  )
}
