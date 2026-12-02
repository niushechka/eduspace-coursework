import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/http'
import { formatClock } from '../../utils/format'
import './LessonVideo.css'

function isApiVideo(url) {
  return typeof url === 'string' && url.startsWith('/api/')
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Кастомный HTML5-плеер без нативных controls браузера. */
function CustomVideoPlayer({ src, title }) {
  const rootRef = useRef(null)
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)

  const syncFromVideo = useCallback(() => {
    const el = videoRef.current
    if (!el) return
    setCurrent(el.currentTime || 0)
    setDuration(Number.isFinite(el.duration) ? el.duration : 0)
    setPlaying(!el.paused && !el.ended)
    setMuted(el.muted)
    setVolume(el.volume)
  }, [])

  useEffect(() => {
    const el = videoRef.current
    if (!el) return undefined
    const onMeta = () => syncFromVideo()
    const onTime = () => setCurrent(el.currentTime || 0)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => setPlaying(false)
    const onVolume = () => {
      setMuted(el.muted)
      setVolume(el.volume)
    }
    el.addEventListener('loadedmetadata', onMeta)
    el.addEventListener('durationchange', onMeta)
    el.addEventListener('timeupdate', onTime)
    el.addEventListener('play', onPlay)
    el.addEventListener('pause', onPause)
    el.addEventListener('ended', onEnded)
    el.addEventListener('volumechange', onVolume)
    syncFromVideo()
    return () => {
      el.removeEventListener('loadedmetadata', onMeta)
      el.removeEventListener('durationchange', onMeta)
      el.removeEventListener('timeupdate', onTime)
      el.removeEventListener('play', onPlay)
      el.removeEventListener('pause', onPause)
      el.removeEventListener('ended', onEnded)
      el.removeEventListener('volumechange', onVolume)
    }
  }, [src, syncFromVideo])

  useEffect(() => {
    const onFs = () => {
      const node = rootRef.current
      setFullscreen(Boolean(document.fullscreenElement && node && document.fullscreenElement === node))
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const togglePlay = useCallback(() => {
    const el = videoRef.current
    if (!el) return
    if (el.paused || el.ended) {
      void el.play().catch(() => {})
    } else {
      el.pause()
    }
  }, [])

  const seekTo = useCallback((seconds) => {
    const el = videoRef.current
    if (!el || !Number.isFinite(seconds)) return
    const max = Number.isFinite(el.duration) ? el.duration : duration
    el.currentTime = clamp(seconds, 0, max || 0)
    setCurrent(el.currentTime)
  }, [duration])

  const onSeekInput = (event) => {
    seekTo(Number(event.target.value))
  }

  const toggleMute = () => {
    const el = videoRef.current
    if (!el) return
    el.muted = !el.muted
    setMuted(el.muted)
  }

  const onVolumeInput = (event) => {
    const el = videoRef.current
    if (!el) return
    const next = clamp(Number(event.target.value), 0, 1)
    el.volume = next
    el.muted = next === 0
    setVolume(next)
    setMuted(el.muted)
  }

  const toggleFullscreen = async () => {
    const node = rootRef.current
    if (!node) return
    try {
      if (document.fullscreenElement === node) {
        await document.exitFullscreen()
      } else if (node.requestFullscreen) {
        await node.requestFullscreen()
      }
    } catch {
      /* браузер мог отклонить fullscreen без жеста */
    }
  }

  const percent = duration > 0 ? (current / duration) * 100 : 0
  const volumePercent = muted ? 0 : volume * 100

  return (
    <div
      ref={rootRef}
      className={`video video--player${fullscreen ? ' video--fullscreen' : ''}`}
    >
      <video
        ref={videoRef}
        className="video__el"
        playsInline
        preload="metadata"
        src={src}
        title={title}
        aria-label={title}
        onClick={togglePlay}
      >
        Ваш браузер не поддерживает воспроизведение видео.
      </video>

      <div className="video__chrome" onClick={(event) => event.stopPropagation()}>
        <div className="video__seek-wrap">
          <div className="video__seek-track" aria-hidden="true">
            <div className="video__seek-fill" style={{ width: `${percent}%` }} />
          </div>
          <input
            className="video__seek"
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(current, duration || 0)}
            aria-label="Перемотка видео"
            aria-valuetext={`${formatClock(current)} из ${formatClock(duration)}`}
            onChange={onSeekInput}
          />
        </div>

        <div className="video__toolbar">
          <button
            type="button"
            className="video__ctrl"
            aria-label={playing ? 'Пауза' : 'Воспроизвести'}
            onClick={togglePlay}
          >
            {playing ? <span className="video__icon video__icon--pause" /> : <span className="video__icon video__icon--play" />}
          </button>

          <span className="video__clock" aria-live="off">
            {formatClock(current)} / {formatClock(duration)}
          </span>

          <div className="video__volume">
            <button
              type="button"
              className="video__ctrl"
              aria-label={muted || volume === 0 ? 'Включить звук' : 'Выключить звук'}
              onClick={toggleMute}
            >
              <span
                className={`video__icon ${muted || volume === 0 ? 'video__icon--mute' : 'video__icon--volume'}`}
              />
            </button>
            <div className="video__vol-wrap">
              <div className="video__vol-track" aria-hidden="true">
                <div className="video__vol-fill" style={{ width: `${volumePercent}%` }} />
              </div>
              <input
                className="video__vol"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                aria-label="Громкость"
                onChange={onVolumeInput}
              />
            </div>
          </div>

          <button
            type="button"
            className="video__ctrl video__ctrl--end"
            aria-label={fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
            onClick={toggleFullscreen}
          >
            <span className={`video__icon ${fullscreen ? 'video__icon--exit-fs' : 'video__icon--fs'}`} />
          </button>
        </div>
      </div>
    </div>
  )
}

/** Плеер урока: реальное HTML5-видео или заглушка с таймером, если файла нет. */
export default function LessonVideo({ duration, title, videoUrl }) {
  const needsFetch = Boolean(videoUrl && isApiVideo(videoUrl))
  const directSrc = videoUrl && !needsFetch ? videoUrl : null
  const [blobUrl, setBlobUrl] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(needsFetch)
  const [wantPlay, setWantPlay] = useState(false)
  const [time, setTime] = useState(0)

  const hasVideo = Boolean(videoUrl)
  const playing = !hasVideo && wantPlay && time < duration
  const playableSrc = directSrc || blobUrl

  useEffect(() => {
    if (!needsFetch) return undefined
    let active = true
    let objectUrl = null
    api
      .blob(videoUrl)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setBlobUrl(objectUrl)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setLoadError(err?.message ?? 'Не удалось загрузить видео')
        setLoading(false)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [needsFetch, videoUrl])

  useEffect(() => {
    if (!playing) return undefined
    const timer = window.setInterval(() => setTime((prev) => Math.min(prev + 1, duration)), 1000)
    return () => window.clearInterval(timer)
  }, [playing, duration])

  if (hasVideo) {
    return (
      <div className="video-shell">
        {loading && (
          <div className="video video--player">
            <div className="video__status" role="status">
              Загружаем видео…
            </div>
          </div>
        )}
        {loadError && (
          <div className="video video--player">
            <div className="video__status video__status--error" role="alert">
              {loadError}
            </div>
          </div>
        )}
        {playableSrc && !loadError && <CustomVideoPlayer src={playableSrc} title={title} />}
      </div>
    )
  }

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
