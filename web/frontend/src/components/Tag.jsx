import './Tag.css'

/** Статус или короткая метка (текст без фона). tone: neutral | flame | truffle | blue | dark */
export default function Tag({ tone = 'neutral', children, className = '' }) {
  return <span className={`tag tag--${tone} ${className}`}>{children}</span>
}
