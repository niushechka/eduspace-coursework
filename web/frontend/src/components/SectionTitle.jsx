import './SectionTitle.css'

/** Заголовок раздела с необязательным действием справа. */
export default function SectionTitle({ right, children }) {
  return (
    <div className="section-title">
      <h2 className="section-title__text">{children}</h2>
      {right}
    </div>
  )
}
