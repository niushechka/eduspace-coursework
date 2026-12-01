import Eyebrow from './Eyebrow'
import Logo from './Logo'
import './Certificate.css'

/**
 * Превью сертификата. printable — при печати страницы остаётся только этот блок
 * (так можно сохранить сертификат в PDF через диалог печати браузера).
 */
export default function Certificate({ cert, printable = false, showScore = false }) {
  return (
    <figure className={printable ? 'certificate certificate--print' : 'certificate'}>
      <div className="certificate__inner">
        <span className="certificate__shape certificate__shape--a" aria-hidden="true" />
        <span className="certificate__shape certificate__shape--b" aria-hidden="true" />
        <Logo />
        <div className="certificate__label">
          <Eyebrow>Сертификат о прохождении курса</Eyebrow>
        </div>
        <div className="certificate__course">{cert.courseTitle}</div>
        <div className="certificate__student">
          Выдан: <b>{cert.student}</b>
        </div>
        <div className="certificate__foot">
          <div>
            <Eyebrow>№ {cert.number}</Eyebrow>
            {showScore && (
              <div className="certificate__meta">
                {cert.date} · итоговый балл {cert.score}
              </div>
            )}
          </div>
          <div className="certificate__teacher">
            <div className="certificate__teacher-name">{cert.teacher}</div>
            <div className="certificate__teacher-role">преподаватель</div>
          </div>
        </div>
      </div>
    </figure>
  )
}
