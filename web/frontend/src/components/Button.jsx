import { Link } from 'react-router-dom'
import './Button.css'

/**
 * Кнопка из UI-кита. Если передан `to` — рендерится как ссылка роутера.
 * kind: primary | dark | secondary | ghost
 */
export default function Button({
  kind = 'primary',
  size = 'md',
  full = false,
  to,
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const classes = ['btn', `btn--${kind}`, `btn--${size}`, full && 'btn--full', className]
    .filter(Boolean)
    .join(' ')

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    )
  }

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  )
}
