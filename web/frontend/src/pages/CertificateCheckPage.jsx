import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as studentApi from '../api/student'
import Button from '../components/Button'
import Card from '../components/Card'
import Certificate from '../components/Certificate'
import Eyebrow from '../components/Eyebrow'
import PageShell from '../components/PageShell'
import Tag from '../components/Tag'
import './CertificateCheckPage.css'

/** Публичная проверка сертификата по номеру (GET /api/certificates/:number). */
export default function CertificateCheckPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const checked = searchParams.get('number')
  const number = checked ? checked.trim().toUpperCase() : ''

  const [input, setInput] = useState(checked ?? '')
  const [error, setError] = useState('')
  const [lookup, setLookup] = useState({ key: '', cert: null, notFound: false, fetchError: '' })

  useEffect(() => {
    if (!number) return undefined
    let active = true
    studentApi
      .checkCertificate(number)
      .then((cert) => {
        if (active) setLookup({ key: number, cert, notFound: false, fetchError: '' })
      })
      .catch((err) => {
        if (!active) return
        if (err?.status === 404) {
          setLookup({ key: number, cert: null, notFound: true, fetchError: '' })
        } else {
          setLookup({
            key: number,
            cert: null,
            notFound: false,
            fetchError: err instanceof Error ? err.message : 'Не удалось проверить сертификат',
          })
        }
      })
    return () => {
      active = false
    }
  }, [number])

  const handleSubmit = (event) => {
    event.preventDefault()
    const value = input.trim()
    if (!value) {
      setError('Введите номер сертификата')
      return
    }
    setError('')
    setSearchParams({ number: value })
  }

  const ready = !number || lookup.key === number
  const cert = ready ? lookup.cert : null

  const facts = cert
    ? [
        ['Студент', cert.student],
        ['Преподаватель', cert.teacher],
        ['Дата выдачи', cert.date],
        ['Итоговый балл', cert.score !== '—' ? `${cert.score} из 100` : '—'],
      ]
    : []

  return (
    <PageShell publicChrome>
      <section className="certcheck__intro">
        <Eyebrow>Публичная проверка</Eyebrow>
        <h1 className="certcheck__title">Проверка сертификата</h1>
        <p className="certcheck__lead">
          Введите номер из сертификата, чтобы убедиться, что он выдан платформой EduSpace.
        </p>

        <form className="certcheck__form" onSubmit={handleSubmit} noValidate>
          <div className="certcheck__field">
            <label className="visually-hidden" htmlFor="cert-number">
              Номер сертификата
            </label>
            <input
              id="cert-number"
              className={error ? 'certcheck__input certcheck__input--error' : 'certcheck__input'}
              placeholder="Например, LK-2026-00417"
              value={input}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'cert-error' : undefined}
              onChange={(event) => setInput(event.target.value)}
            />
            {error && (
              <span className="certcheck__error" id="cert-error" role="alert">
                {error}
              </span>
            )}
          </div>
          <Button type="submit">Проверить</Button>
        </form>
      </section>

      {checked && (
        <section className="certcheck__result" aria-live="polite">
          {!ready ? (
            <Card className="certcheck__missing">
              <p className="certcheck__missing-text" role="status">
                Проверяем сертификат…
              </p>
            </Card>
          ) : lookup.fetchError ? (
            <Card className="certcheck__missing">
              <h2 className="certcheck__missing-title">Ошибка проверки</h2>
              <p className="certcheck__missing-text">{lookup.fetchError}</p>
            </Card>
          ) : cert ? (
            <div className="certcheck__found">
              <Certificate cert={cert} />
              <div>
                <Tag tone="blue">Сертификат подлинный</Tag>
                <h2 className="certcheck__course">{cert.courseTitle}</h2>
                <p className="certcheck__note">Курс пройден полностью: все уроки, тесты и домашние задания приняты.</p>
                <dl className="certcheck__facts">
                  {facts.map(([label, value]) => (
                    <div key={label} className="certcheck__fact">
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                  <div className="certcheck__fact">
                    <dt>Номер</dt>
                    <dd>
                      <Eyebrow color="var(--abyss)">{cert.number}</Eyebrow>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : (
            <Card className="certcheck__missing">
              <h2 className="certcheck__missing-title">Сертификат не найден</h2>
              <p className="certcheck__missing-text">
                По номеру «{checked.trim() || '—'}» ничего не нашлось. Проверьте номер: он указан в нижнем
                левом углу сертификата.
              </p>
            </Card>
          )}
        </section>
      )}
    </PageShell>
  )
}
