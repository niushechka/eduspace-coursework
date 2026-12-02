import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import * as studentApi from '../../api/student'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Certificate from '../../components/Certificate'
import PageHeader from '../../components/PageHeader'
import StudentLayout from '../../components/StudentLayout'
import { useStudentData } from '../../context/useStudentData'
import './CertificatesPage.css'

/** Сертификаты студента: список из /api/student/certificates, превью, печать и ссылка на проверку. */
export default function CertificatesPage() {
  const { data } = useStudentData()
  const [state, setState] = useState({ loaded: false, certs: [], error: '' })
  const [selectedNumber, setSelectedNumber] = useState(null)
  const [copied, setCopied] = useState('')

  const loadCerts = useCallback(async () => {
    try {
      const certs = await studentApi.getCertificates()
      setState({ loaded: true, certs, error: '' })
    } catch (err) {
      setState((prev) => ({
        loaded: true,
        certs: prev.certs,
        error: err instanceof Error ? err.message : 'Не удалось загрузить сертификаты',
      }))
    }
  }, [])

  useEffect(() => {
    let active = true
    studentApi
      .getCertificates()
      .then((certs) => {
        if (active) setState({ loaded: true, certs, error: '' })
      })
      .catch((err) => {
        if (active) {
          setState({
            loaded: true,
            certs: [],
            error: err instanceof Error ? err.message : 'Не удалось загрузить сертификаты',
          })
        }
      })
    return () => {
      active = false
    }
  }, [])

  const myCerts = state.certs
  const openNumber = selectedNumber ?? myCerts[0]?.number ?? null
  const activeCert = myCerts.find((cert) => cert.number === openNumber) ?? null

  const certCourseIds = new Set(myCerts.map((cert) => cert.courseId))
  const upcoming = (data.courses ?? []).filter(
    (entry) =>
      entry.enrollment?.uiStatus === 'enrolled' &&
      entry.course?.status !== 'blocked' &&
      !certCourseIds.has(entry.course.id),
  )

  const copyLink = async (cert) => {
    const url = `${window.location.origin}/certificates?number=${cert.number}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied('Ссылка скопирована')
    } catch {
      setCopied(`Скопируйте вручную: ${url}`)
    }
  }

  return (
    <StudentLayout>
      <PageHeader title="Сертификаты" />

      <div className="certs">
        {!state.loaded ? (
          <Card>
            <span role="status">Загружаем сертификаты…</span>
          </Card>
        ) : state.error && myCerts.length === 0 ? (
          <Card>
            <p>{state.error}</p>
            <Button kind="secondary" size="sm" onClick={loadCerts}>
              Повторить
            </Button>
          </Card>
        ) : myCerts.length === 0 ? (
          <Card>Сертификатов пока нет — они выдаются после завершения курса.</Card>
        ) : (
          <ul className="certs__list">
            {myCerts.map((cert) => (
              <li
                key={cert.number}
                className={cert.number === openNumber ? 'certs__item is-open' : 'certs__item'}
              >
                <div className="certs__info">
                  <div className="certs__title">{cert.courseTitle}</div>
                  <div className="certs__sub">
                    № {cert.number} — выдан {cert.date}
                  </div>
                </div>
                <div className="certs__actions">
                  <Button
                    kind="secondary"
                    size="sm"
                    aria-pressed={cert.number === openNumber}
                    onClick={() => setSelectedNumber(cert.number)}
                  >
                    Открыть
                  </Button>
                  <Button kind="ghost" size="sm" to={`/certificates?number=${cert.number}`}>
                    Проверить →
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {activeCert && (
          <div className="certs__preview">
            <Certificate cert={activeCert} printable showScore />
            <div className="certs__preview-actions">
              <Button kind="dark" onClick={() => window.print()}>
                Скачать PDF
              </Button>
              <Button kind="secondary" onClick={() => copyLink(activeCert)}>
                Скопировать ссылку
              </Button>
            </div>
            <p className="certs__hint" role="status">
              {copied || 'В диалоге печати выберите «Сохранить как PDF».'}
            </p>
          </div>
        )}

        {upcoming.length > 0 && (
          <ul className="upcoming">
            {upcoming.map((entry) => {
              const p = entry.progress ?? { percent: 0 }
              return (
                <li key={entry.course.id} className="upcoming__item">
                  <span className="upcoming__box" aria-hidden="true" />
                  <div>
                    <div className="upcoming__title">{entry.course.title}</div>
                    <div className="upcoming__sub">
                      Пройдено {p.percent}% — сертификат будет доступен после завершения курса
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <p className="certs__hint">
          Проверить подлинность любого сертификата можно на странице{' '}
          <Link to="/certificates" className="certs__link">
            проверки по номеру
          </Link>
          .
        </p>
      </div>
    </StudentLayout>
  )
}
