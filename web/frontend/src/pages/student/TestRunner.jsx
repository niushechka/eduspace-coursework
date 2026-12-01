import { useCallback, useEffect, useRef, useState } from 'react'
import Button from '../../components/Button'
import Check from '../../components/Check'
import CopyGuard from '../../components/CopyGuard'
import Eyebrow from '../../components/Eyebrow'
import { formatClock } from '../../utils/format'
import { VIOLATION, closeAway, isInvalid, mergeViolation } from '../../utils/proctoring'
import './TestRunner.css'

const LETTERS = 'АБВГДЕЖЗИК'

function initialSelections(questions) {
  return questions.map((q) => (q.options ?? []).filter((o) => o.selected).map((o) => o.id))
}

function initialDeadline(attempt, limitMin) {
  if (attempt?.expiresAt) {
    const t = new Date(attempt.expiresAt).getTime()
    if (!Number.isNaN(t)) return t
  }
  const base = attempt?.startedAt ? new Date(attempt.startedAt).getTime() : Date.now()
  return (Number.isNaN(base) ? Date.now() : base) + limitMin * 60 * 1000
}

/**
 * Прохождение теста на весь экран: таймер по серверному expiresAt, single/multiple вопросы,
 * сохранение ответов, фиксация нарушений прокторинга на сервере.
 */
export default function TestRunner({
  title,
  attempt,
  attemptNo,
  maxAttempts,
  questions,
  limitMin,
  passCount,
  onSaveAnswer,
  onFinish,
  onViolation,
}) {
  const limitSec = limitMin * 60
  const [deadlineMs] = useState(() => initialDeadline(attempt, limitMin))
  const [now, setNow] = useState(() => Date.now())
  const [answers, setAnswers] = useState(() => initialSelections(questions))
  const [index, setIndex] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [violations, setViolations] = useState(() => (attempt?.invalid ? [{ type: VIOLATION.TAB_HIDDEN, at: attempt.startedAt }] : []))
  const [returnNotice, setReturnNotice] = useState(false)

  const finishedRef = useRef(false)
  const violationsRef = useRef(violations)
  const answersRef = useRef(answers)
  const indexRef = useRef(0)
  const awayRef = useRef(null)
  const counterRef = useRef(0)
  const blurTimerRef = useRef(null)
  const questionStartRef = useRef(0)
  const questionTimesRef = useRef(questions.map(() => 0))

  const onViolationRef = useRef(onViolation)
  const onSaveAnswerRef = useRef(onSaveAnswer)
  const noticeButtonRef = useRef(null)

  useEffect(() => {
    questionStartRef.current = Date.now()
  }, [])

  useEffect(() => {
    onViolationRef.current = onViolation
    onSaveAnswerRef.current = onSaveAnswer
    indexRef.current = index
    answersRef.current = answers
  }, [onViolation, onSaveAnswer, index, answers])

  const flushQuestionTime = useCallback((idx) => {
    const nowTs = Date.now()
    const elapsed = questionStartRef.current > 0
      ? Math.max(0, Math.round((nowTs - questionStartRef.current) / 1000))
      : 0
    questionTimesRef.current[idx] = (questionTimesRef.current[idx] ?? 0) + elapsed
    questionStartRef.current = nowTs
    return questionTimesRef.current[idx]
  }, [])

  const postViolationEvent = useCallback((event) => {
    onViolationRef.current?.({
      type: event.type,
      at: event.at,
      durationAwayMs: event.durationAwayMs ?? null,
      atQuestionIndex: event.atQuestionIndex ?? null,
    })
  }, [])

  const record = useCallback(
    (type) => {
      if (finishedRef.current) return
      counterRef.current += 1
      const event = {
        id: `v${counterRef.current}-${Date.now()}`,
        type,
        at: new Date().toISOString(),
        atQuestionIndex: indexRef.current,
      }
      const next = mergeViolation(violationsRef.current, event)
      if (next === violationsRef.current) return
      violationsRef.current = next
      setViolations(next)
      const latest = next[next.length - 1]

      // Если событие — window_blur, даём 100 мс: браузер часто шлёт visibilitychange (tab_hidden) сразу следом.
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current)
        blurTimerRef.current = null
      }
      if (latest.type === VIOLATION.WINDOW_BLUR) {
        blurTimerRef.current = setTimeout(() => {
          blurTimerRef.current = null
          postViolationEvent(latest)
        }, 100)
      } else {
        postViolationEvent(latest)
      }
    },
    [postViolationEvent],
  )

  useEffect(() => {
    const leave = (type) => {
      if (finishedRef.current) return
      if (awayRef.current === null) awayRef.current = Date.now()
      record(type)
    }
    const back = () => {
      if (finishedRef.current || awayRef.current === null) return
      const away = Date.now() - awayRef.current
      awayRef.current = null
      const next = closeAway(violationsRef.current, away)
      if (next !== violationsRef.current) {
        violationsRef.current = next
        setViolations(next)
        const closed = next.find((item) => item.durationAwayMs === away)
        if (closed) {
          if (blurTimerRef.current) {
            clearTimeout(blurTimerRef.current)
            blurTimerRef.current = null
          }
          postViolationEvent(closed)
        }
      }
      if (isInvalid(next)) setReturnNotice(true)
    }
    const onVisibility = () => (document.hidden ? leave(VIOLATION.TAB_HIDDEN) : back())
    const onBlur = () => leave(VIOLATION.WINDOW_BLUR)
    const onFocus = () => {
      if (!document.hidden) back()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [record, postViolationEvent])

  useEffect(() => {
    if (returnNotice) noticeButtonRef.current?.focus()
  }, [returnNotice])

  const invalid = isInvalid(violations)
  const secondsLeft = Math.max(0, Math.floor((deadlineMs - now) / 1000))
  const answered = answers.filter((list) => list.length > 0).length
  const unanswered = questions.length - answered
  const question = questions[index]
  const isMultiple = question?.kind === 'multiple'
  const isLast = index === questions.length - 1

  const finish = useCallback(
    async (auto) => {
      if (finishedRef.current) return
      finishedRef.current = true
      setSubmitting(true)
      setSubmitError('')
      flushQuestionTime(indexRef.current)
      const payload = questions.map((q, i) => ({
        questionId: q.id,
        optionIds: answersRef.current[i] ?? [],
        timeSec: questionTimesRef.current[i] ?? 0,
      }))
      try {
        await onFinish(payload, auto)
      } catch (err) {
        finishedRef.current = false
        setSubmitting(false)
        setSubmitError(err instanceof Error ? err.message : 'Не удалось завершить тест. Попробуйте ещё раз.')
      }
    },
    [flushQuestionTime, onFinish, questions],
  )

  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= deadlineMs) void finish(true)
    }, 500)
    return () => window.clearInterval(timer)
  }, [finish, deadlineMs])

  const choose = (optionId) => {
    const currentList = answers[index] ?? []
    const nextList = isMultiple
      ? currentList.includes(optionId)
        ? currentList.filter((id) => id !== optionId)
        : [...currentList, optionId]
      : [optionId]
    setAnswers((prev) => prev.map((list, i) => (i === index ? nextList : list)))
    const timeSec = flushQuestionTime(index)
    onSaveAnswerRef.current?.([{ questionId: question.id, optionIds: nextList, timeSec }])
  }

  const switchTo = (nextIdx) => {
    flushQuestionTime(index)
    setConfirming(false)
    setIndex(nextIdx)
  }

  const goNext = () => {
    flushQuestionTime(index)
    if (isLast) setConfirming(true)
    else setIndex((prev) => prev + 1)
  }

  return (
    <CopyGuard className="runner" global onAttempt={() => record(VIOLATION.COPY)}>
      <header className="runner__bar">
        <h1 className="runner__title">{title}</h1>
        <Eyebrow color="var(--footer-text)">
          Попытка {attemptNo} из {maxAttempts}
        </Eyebrow>
        <span
          className={violations.length > 0 ? 'runner__viol runner__viol--on' : 'runner__viol'}
          title="Нарушения правил фиксируются и видны преподавателю"
        >
          Нарушений: {violations.length}
        </span>
        <div className="runner__timer">
          <Eyebrow color="var(--footer-text)">Осталось</Eyebrow>
          <span
            className="runner__clock"
            role="timer"
            aria-label={`Осталось времени: ${formatClock(secondsLeft)}`}
          >
            {formatClock(secondsLeft)}
          </span>
        </div>
      </header>

      {invalid && (
        <p className="runner__invalid" role="status">
          Вы покидали страницу теста: нарушение зафиксировано и видно преподавателю. Попытка не будет засчитана.
        </p>
      )}

      <div className="runner__body">
        <main className="runner__main">
          {confirming ? (
            <section className="submit" role="alertdialog" aria-labelledby="submit-title">
              <Eyebrow>Последний шаг</Eyebrow>
              <h2 id="submit-title" className="runner__question">
                Отправить тест на проверку?
              </h2>
              <p className="submit__lead">
                Отвечено: {answered} из {questions.length}.{' '}
                {unanswered > 0
                  ? `Без ответа: ${unanswered} — они будут засчитаны как ошибки.`
                  : 'Вы ответили на все вопросы.'}
              </p>
              <p className="submit__warn">После отправки изменить ответы нельзя.</p>
              {submitError && (
                <p className="notice notice--danger" role="alert">
                  {submitError}
                </p>
              )}
              <div className="runner__actions">
                <Button kind="secondary" disabled={submitting} onClick={() => setConfirming(false)}>
                  Вернуться к ответам
                </Button>
                <Button kind="dark" disabled={submitting} onClick={() => finish(false)}>
                  {submitting ? 'Отправляем…' : 'Отправить'}
                </Button>
              </div>
            </section>
          ) : (
            <>
              <Eyebrow>
                Вопрос {index + 1} из {questions.length} · {isMultiple ? 'несколько вариантов' : 'один вариант'}
              </Eyebrow>
              <h2 className="runner__question">{question.text}</h2>

              <fieldset className="runner__options">
                <legend className="visually-hidden">Варианты ответа</legend>
                {question.options.map((option, optionIndex) => {
                  const selected = (answers[index] ?? []).includes(option.id)
                  return (
                    <Check
                      key={option.id}
                      type={isMultiple ? 'checkbox' : 'radio'}
                      name={`question-${question.id}`}
                      className={selected ? 'option option--on' : 'option'}
                      checked={selected}
                      onChange={() => choose(option.id)}
                    >
                      <span className="option__letter">{LETTERS[optionIndex] ?? optionIndex + 1}</span>
                      <span>{option.text}</span>
                    </Check>
                  )
                })}
              </fieldset>

              <div className="runner__actions">
                <Button kind="secondary" disabled={index === 0} onClick={() => switchTo(index - 1)}>
                  ← Назад
                </Button>
                <Button kind="dark" onClick={goNext}>
                  {isLast ? 'К завершению' : 'Ответить и дальше →'}
                </Button>
              </div>
            </>
          )}
        </main>

        <aside className="runner__aside">
          <Eyebrow>Навигация по вопросам</Eyebrow>
          <ol className="runner__grid">
            {questions.map((q, i) => {
              const hasAnswer = (answers[i] ?? []).length > 0
              const state = i === index ? 'current' : hasAnswer ? 'answered' : 'empty'
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    className={`qnav qnav--${state}`}
                    aria-current={i === index ? 'step' : undefined}
                    aria-label={`Вопрос ${i + 1}${hasAnswer ? ', есть ответ' : ', без ответа'}`}
                    onClick={() => switchTo(i)}
                  >
                    {i + 1}
                  </button>
                </li>
              )
            })}
          </ol>

          <ul className="runner__facts">
            <li>
              Отвечено: {answered} из {questions.length}
            </li>
            <li>Время: {limitMin} минут (всего {formatClock(limitSec)}), по истечении тест завершится сам</li>
            <li>
              Проходной балл: {passCount} из {questions.length}
            </li>
          </ul>

          <div className="runner__finish">
            <Button full onClick={() => setConfirming(true)} disabled={confirming || submitting}>
              Завершить тест
            </Button>
          </div>
        </aside>
      </div>

      {returnNotice && (
        <div className="notice" role="presentation">
          <div
            className="notice__box"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="notice-title"
            onKeyDown={(event) => {
              if (event.key === 'Tab') {
                event.preventDefault()
                noticeButtonRef.current?.focus()
              }
            }}
          >
            <h2 id="notice-title" className="notice__title">
              Вы покинули страницу теста
            </h2>
            <p className="notice__text">
              Нарушение зафиксировано и будет видно преподавателю. Попытка не будет засчитана.
            </p>
            <Button ref={noticeButtonRef} kind="dark" onClick={() => setReturnNotice(false)}>
              Понятно, продолжить
            </Button>
          </div>
        </div>
      )}
    </CopyGuard>
  )
}
