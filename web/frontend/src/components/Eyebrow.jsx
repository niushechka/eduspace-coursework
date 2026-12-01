import './Eyebrow.css'

/** Мелкая подпись капсом (метки, счётчики). */
export default function Eyebrow({ color, children }) {
  return (
    <span className="eyebrow" style={color ? { color } : undefined}>
      {children}
    </span>
  )
}
