import './CourseCover.css'

/**
 * Плоская геометрическая обложка курса (без картинок). variant — 0–5 из палитры.
 * Используется как миниатюра в списках и блок «Продолжить».
 */
export default function CourseCover({ variant = 0, height = 56, label, radius = 0, className = '' }) {
  return (
    <div
      className={`cover cover--${variant % 6} ${className}`}
      style={{ height, borderRadius: radius }}
      aria-hidden="true"
    >
      <span className="cover__shape cover__shape--b" />
      <span className="cover__shape cover__shape--c" />
      {label && <span className="cover__label">{label}</span>}
    </div>
  )
}
