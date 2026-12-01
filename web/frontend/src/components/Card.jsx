import './Card.css'

/** Светлая карточка с рамкой. pad — внутренний отступ (px). */
export default function Card({ pad = 20, as: Tag = 'div', className = '', style, children, ...rest }) {
  return (
    <Tag className={`card ${className}`} style={{ padding: pad, ...style }} {...rest}>
      {children}
    </Tag>
  )
}
