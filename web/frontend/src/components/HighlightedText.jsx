import { highlightParts } from '../utils/cabinetSearch'
import './HighlightedText.css'

/** Текст с выделенным совпадением запроса (жирный + подчёркивание, без заливки). */
export default function HighlightedText({ text, query }) {
  return highlightParts(text, query).map((part, i) =>
    part.match ? (
      <mark key={i} className="search-mark">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  )
}
