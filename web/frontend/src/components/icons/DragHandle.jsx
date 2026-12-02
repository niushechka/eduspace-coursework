/**
 * Шеститочечный grip для drag-and-drop (2×3), цвет — currentColor.
 */
export default function DragHandle({ size = 16, className = '' }) {
  const dots = [
    [5, 4],
    [11, 4],
    [5, 8],
    [11, 8],
    [5, 12],
    [11, 12],
  ]
  return (
    <svg
      className={`drag-handle-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {dots.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.35" />
      ))}
    </svg>
  )
}
