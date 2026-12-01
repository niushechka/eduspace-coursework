import './ProgressBar.css'

/** Полоса прогресса. `dark` — вариант для тёмного фона. */
export default function ProgressBar({ value, dark = false, height = 6, label = 'Прогресс' }) {
  const safe = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div
      className={dark ? 'progress progress--dark' : 'progress'}
      style={{ height, borderRadius: height }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safe}
    >
      <div className="progress__bar" style={{ width: `${safe}%` }} />
    </div>
  )
}
