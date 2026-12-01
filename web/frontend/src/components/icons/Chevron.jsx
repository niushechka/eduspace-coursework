const ROTATION = { down: 0, left: 90, up: 180, right: -90 }

/**
 * Единая иконка-шеврон (16×16, штрих currentColor, без заливки).
 * direction: 'down' (по умолчанию) | 'up' | 'left' | 'right' — поворот вокруг центра.
 * Цвет наследуется от текста родителя; анимацию поворота задаёт родительский CSS.
 */
export default function Chevron({ direction = 'down', size = 16, className = '' }) {
  const rotation = ROTATION[direction] ?? 0
  return (
    <svg
      className={`chevron ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
    >
      <path
        d="M3.5 6 8 10.5 12.5 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
