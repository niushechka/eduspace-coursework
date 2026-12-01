import { useEffect, useState } from 'react'
import { formatClock } from '../../utils/format'
import './LessonVideo.css'

/** Заглушка видеоплеера: кнопка запуска и бегущее время (без реального видео). */
export default function LessonVideo({ duration, title }) {
  const [wantPlay, setWantPlay] = useState(false)
  const [time, setTime] = useState(0)
  const playing = wantPlay && time < duration

  useEffect(() => {
    if (!playing) return undefined
    const timer = window.setInterval(() => setTime((prev) => Math.min(prev + 1, duration)), 1000)
    return () => window.clearInterval(timer)
  }, [playing, duration])

  const percent = duration ? (time / duration) * 100 : 0

  return (
    <div className="video">
      <button
        type="button"
        className="video__button"
        aria-label={`${playing ? 'Пауза' : 'Смотреть'}: ${title}`}
        onClick={() => setWantPlay(!playing)}
      >
        {playing ? <span className="video__pause" /> : <span className="video__play" />}
      </button>
      <div className="video__time">
        {formatClock(time)} / {formatClock(duration)}
      </div>
      <div className="video__line" style={{ width: `${percent}%` }} />
    </div>
  )
}
