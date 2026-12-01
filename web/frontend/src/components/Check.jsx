import './Check.css'

/**
 * Чекбокс или радиокнопка в стиле макета.
 * Нативный input остаётся в DOM (доступность, клавиатура), визуально скрыт.
 */
export default function Check({ type = 'checkbox', children, className = '', ...inputProps }) {
  return (
    <label className={`check check--${type} ${className}`}>
      <input type={type} className="check__input" {...inputProps} />
      <span className="check__box" aria-hidden="true" />
      {children}
    </label>
  )
}
