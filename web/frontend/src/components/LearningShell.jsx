import SiteFooter from './SiteFooter'
import StudentLayout from './StudentLayout'
import './LearningPlayer.css'

/** Шапка кабинета и подвал вокруг контента обучения; основная область — между ними. */
export default function LearningShell({ children }) {
  return (
    <StudentLayout bare>
      <div className="player">{children}</div>
      <SiteFooter />
    </StudentLayout>
  )
}
