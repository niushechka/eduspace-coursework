import { useCallback, useEffect, useRef, useState } from 'react'
import Button from '../../components/Button'
import Check from '../../components/Check'
import Eyebrow from '../../components/Eyebrow'
import { formatClock } from '../../utils/format'
import './TestRunner.css'

const LETTERS = 'АБВГДЕ'

/**
 * Прохождение теста на весь экран: таймер, навигация по вопросам, подтверждение завершения.
 * onFinish(answers, durationSec, auto) вызывается один раз.
 */
export default function TestRunner({ title, attemptNo, maxAttempts, questions, limitMin, passCount, onFinish }) {
  const limitSec = limitMin * 60
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(startedAt)
  const [answers, setAnswers] = useState(() => questions.map(() => null))
  const [index, setIndex] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const finishedRef = useRef(false)

  const secondsLeft = Math.max(0, limitSec - Math.floor((now - startedAt) / 1000))
  const answered = answers.filter((answer) => answer !== null).length
  const question = questions[index]
  const isLast = index === questions.length - 1

  const finish = useCallback(
    (auto) => {
      if (finishedRef.current) return
      finishedRef.current = true
      const spent = Math.min(limitSec, Math.round((Date.now() - startedAt) / 1000))
      onFinish(answers, spent, auto)
    },
    [answers, limitSec, startedAt, onFinish],
  )

  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current - startedAt >= limitSec * 1000) finish(true)
    }, 500)
    return () => window.clearInterval(timer)
  }, [finish, startedAt, limitSec])

  const choose = (optionIndex) =>
    setAnswers((prev) => prev.map((value, i) => (i === index ? optionIndex : value)))

  const goNext = () => {
    if (isLast) setConfirming(true)
    else setIndex((prev) => prev + 1)
  }

  return (
    <div className="runner">
      <header className="runner__bar">
        <h1 className="runner__title">{title}</h1>
        <Eyebrow color="var(--footer-text)">
          Попытка {attemptNo} из {maxAttempts}
        </Eyebrow>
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

      <div className="runner__body">
        <main className="runner__main">
          <Eyebrow>
            Вопрос {index + 1} из {questions.length} · один вариант
          </Eyebrow>
          <h2 className="runner__question">{question.q}</h2>

          <fieldset className="runner__options">
            <legend className="visually-hidden">Варианты ответа</legend>
            {question.opts.map((option, optionIndex) => (
              <Check
                key={option}
                type="radio"
                name={`question-${index}`}
                className={
                  answers[index] === optionIndex ? 'option option--on' : 'option'
                }
                checked={answers[index] === optionIndex}
                onChange={() => choose(optionIndex)}
              >
                <span className="option__letter">{LETTERS[optionIndex]}</span>
                <span>{option}</span>
              </Check>
            ))}
          </fieldset>

          <div className="runner__actions">
            <Button kind="secondary" disabled={index === 0} onClick={() => setIndex((prev) => prev - 1)}>
              ← Назад
            </Button>
            <Button kind="dark" onClick={goNext}>
              {isLast ? 'К завершению' : 'Ответить и дальше →'}
            </Button>
          </div>
        </main>

        <aside className="runner__aside">
          <Eyebrow>Навигация по вопросам</Eyebrow>
          <ol className="runner__grid">
            {questions.map((_, i) => {
              const state = i === index ? 'current' : answers[i] !== null ? 'answered' : 'empty'
              return (
                <li key={i}>
                  <button
                    type="button"
                    className={`qnav qnav--${state}`}
                    aria-current={i === index ? 'step' : undefined}
                    aria-label={`Вопрос ${i + 1}${answers[i] !== null ? ', есть ответ' : ', без ответа'}`}
                    onClick={() => setIndex(i)}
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
            <li>Время: {limitMin} минут, по истечении тест завершится сам</li>
            <li>
              Проходной балл: {passCount} из {questions.length}
            </li>
          </ul>

          <div className="runner__finish">
            {confirming ? (
              <div className="runner__confirm" role="alertdialog" aria-label="Завершить тест?">
                <p>
                  {answered < questions.length
                    ? `Без ответа осталось вопросов: ${questions.length - answered}. Они будут засчитаны как ошибки.`
                    : 'Вы ответили на все вопросы.'}
                </p>
                <Button full onClick={() => finish(false)}>
                  Да, завершить
                </Button>
                <Button kind="secondary" full onClick={() => setConfirming(false)}>
                  Продолжить тест
                </Button>
              </div>
            ) : (
              <Button full onClick={() => setConfirming(true)}>
                Завершить тест
              </Button>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
