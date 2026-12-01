import './Avatar.css'

/** Круглый аватар: фото или инициалы на цветном фоне. */
export default function Avatar({ name, size = 36, tone = 0, src }) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
  const style = { width: size, height: size, fontSize: size * 0.38 }

  if (src) {
    return <img className="avatar avatar--photo" src={src} alt={name} style={style} />
  }
  return (
    <span className={`avatar avatar--${tone % 4}`} style={style} aria-hidden="true">
      {initials}
    </span>
  )
}
