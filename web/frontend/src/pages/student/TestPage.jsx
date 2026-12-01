import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { getCourse } from '../../data/catalog'
import { getTestDef } from '../../data/tests'
import { formatClock, nowLabel, pluralize } from '../../utils/format'
import { continuePath, getModuleOf, itemStatus, testInfo } from '../../utils/learning'
import NotFoundPage from '../NotFoundPage'
import TestRunner from './TestRunner'
import './TestPage.css'

export default function TestPage() {
  const { courseId, testId } = useParams()
  return <TestScreen key={`${courseId}/${testId}`} courseId={courseId} testId={testId} />
}

function TestScreen({ courseId, testId }) {
  const { data, finishAttempt } = useStudentData()
  const [view, setView] = useState({ stage: 'intro' })

  const course = getCourse(courseId)
  const item = course ? getModuleOf(courseId, testId) : null

  if (!course || !item || item.type !== 'test') return <NotFoundPage />
  if (data.enrollments[courseId] !== 'enrolled') return <Navigate to="/my-courses" replace />

  const def = getTestDef(courseId, testId)
  const title = def.title ?? `${item.title} · ${item.moduleShort}`
  const info = testInfo(data, courseId, testId, def)
  const locked = itemStatus(data, courseId, item) === 'locked'
  const total = def.questions?.length ?? null
  const passCount = total ? Math.ceil((def.passPercent / 100) * total) : null
  const canStart = !locked && Boolean(def.questions) && info.left > 0

  const handleFinish = (answers, durationSec, auto) => {
    const correct = answers.filter((answer, i) => answer === def.questions[i].right).length
    const attempt = {
      n: info.used + 1,
      correct,
      total: def.questions.length,
      durationSec,
      finishedAt: nowLabel(),
      passed: (correct / def.questions.length) * 100 >= def.passPercent,
      answers,
      auto,
    }
    finishAttempt(courseId, testId, attempt)
    setView({ stage: 'result', attempt })
  }

  if (view.stage === 'run') {
    return (
      <TestRunner
        title={title}
        attemptNo={info.used + 1}
        maxAttempts={def.maxAttempts}
        questions={def.questions}
        limitMin={def.timeLimitMin}
        passCount={passCount}
        onFinish={handleFinish}
      />
    )
  }

  const breadcrumb = (
    <nav className="crumbs" aria-label="Навигация по разделам">
      <Link to="/tests">Тесты</Link> / {course.title} / {item.moduleTitle}
    </nav>
  )

  if (view.stage === 'result') {
    const { attempt } = view
    const percent = Math.round((attempt.correct / attempt.total) * 100)
    const mistakes = def.questions
      .map((question, i) => ({ question, number: i + 1, answer: attempt.answers?.[i] ?? null }))
      .filter(({ question, answer }) => answer !== question.right)
    const left = Math.max(0, def.maxAttempts - info.used)

    const stats = [
      { value: `${attempt.correct} / ${attempt.total}`, label: 'правильных ответов', tone: 'dark' },
      { value: `${percent}%`, label: `проходной порог — ${def.passPercent}%`, tone: 'paper' },
      { value: formatClock(attempt.durationSec), label: `из ${formatClock(def.timeLimitMin * 60)} минут`, tone: 'paper' },
      attempt.passed
        ? { value: 'Зачтено', label: 'попытка засчитана', tone: 'flame' }
        : { value: 'Не зачтено', label: `нужно не меньше ${def.passPercent}%`, tone: 'truffle' },
    ]

    return (
      <StudentLayout>
        {breadcrumb}
        <PageHeader
          title={`Результат: ${title.charAt(0).toLowerCase()}${title.slice(1)}`}
          sub={`${course.title} · попытка ${attempt.n} из ${def.maxAttempts} · завершена ${attempt.finishedAt}`}
          right={
            <>
              {left > 0 && (
                <Button kind="secondary" onClick={() => setView({ stage: 'run' })}>
                  Пройти ещё раз (осталось {left})
                </Button>
              )}
              <Button kind="dark" to={continuePath(data, courseId)}>
                К курсу
              </Button>
            </>
          }
        />

        {attempt.auto && (
          <p className="test__note" role="status">
            Время вышло — тест завершён автоматически.
          </p>
        )}

        <div className="stats">
          {stats.map((stat) => (
            <div key={stat.label} className={`stats__cell stats__cell--${stat.tone}`}>
              <div className="stats__value">{stat.value}</div>
              <div className="stats__label">{stat.label}</div>
            </div>
          ))}
        </div>

        <SectionTitle right={<Eyebrow>{pluralize(mistakes.length, 'ошибка', 'ошибки', 'ошибок')}</Eyebrow>}>
          Разбор ошибок
        </SectionTitle>
        {!attempt.answers ? (
          <Card>Разбор для этой попытки недоступен.</Card>
        ) : mistakes.length === 0 ? (
          <Card>Ошибок нет — все ответы верные.</Card>
        ) : (
          <ol className="mistakes">
            {mistakes.map(({ question, number, answer }) => (
              <li key={number}>
                <Card>
                  <div className="mistake">
                    <span className="mistake__num">№{number}</span>
                    <div className="mistake__body">
                      <h3 className="mistake__q">{question.q}</h3>
                      <div className="mistake__answers">
                        <div>
                          <Eyebrow color="var(--truffle)">Ваш ответ</Eyebrow>
                          <div className="mistake__wrong">
                            {answer === null ? 'Нет ответа' : question.opts[answer]}
                          </div>
                        </div>
                        <div>
                          <Eyebrow color="var(--blue)">Правильный ответ</Eyebrow>
                          <div className="mistake__right">{question.opts[question.right]}</div>
                        </div>
                      </div>
                      <p className="mistake__explain">{question.explain}</p>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </StudentLayout>
    )
  }

  // Вводный экран перед попыткой
  const rows = info.attempts.map((attempt) => [
    `Попытка ${attempt.n}`,
    attempt.finishedAt,
    `${attempt.correct} / ${attempt.total}`,
    formatClock(attempt.durationSec),
    <Tag key="s" tone={attempt.passed ? 'blue' : 'truffle'}>
      {attempt.passed ? 'Зачтено' : 'Не зачтено'}
    </Tag>,
    attempt.answers ? (
      <Button key="b" kind="ghost" size="sm" onClick={() => setView({ stage: 'result', attempt })}>
        Разбор ошибок
      </Button>
    ) : null,
  ])

  const rules = [
    { label: 'Вопросов', value: total ?? '—' },
    { label: 'Время', value: `${def.timeLimitMin} минут` },
    { label: 'Проходной балл', value: passCount ? `${passCount} из ${total}` : `${def.passPercent}%` },
    { label: 'Попытки', value: `использовано ${info.used} из ${def.maxAttempts}` },
  ]

  return (
    <StudentLayout>
      {breadcrumb}
      <PageHeader
        title={title}
        sub={course.title}
        right={
          info.passed ? (
            <Tag tone="blue">Тест зачтён</Tag>
          ) : locked ? (
            <Tag tone="truffle">Модуль закрыт</Tag>
          ) : null
        }
      />

      <div className="test__layout">
        <div>
          <dl className="rules">
            {rules.map((rule) => (
              <div key={rule.label} className="rules__item">
                <dt>
                  <Eyebrow>{rule.label}</Eyebrow>
                </dt>
                <dd>{rule.value}</dd>
              </div>
            ))}
          </dl>

          <p className="test__text">
            После завершения попытки появится результат с разбором каждой ошибки. Таймер запускается сразу
            после нажатия кнопки и не останавливается, пока вы не завершите тест.
          </p>

          <div className="test__start">
            {locked ? (
              <p className="test__note">Модуль пока закрыт: завершите предыдущие уроки и тесты.</p>
            ) : !def.questions ? (
              <p className="test__note">Вопросы к этому тесту ещё не опубликованы.</p>
            ) : info.left === 0 ? (
              <p className="test__note">Все попытки использованы.</p>
            ) : (
              <Button onClick={() => setView({ stage: 'run' })} disabled={!canStart}>
                {info.passed ? 'Улучшить результат' : 'Начать попытку'} {info.used + 1} из {def.maxAttempts}
              </Button>
            )}
          </div>
        </div>

        <section aria-labelledby="attempts-title">
          <div id="attempts-title">
            <SectionTitle>История попыток</SectionTitle>
          </div>
          {rows.length === 0 ? (
            <Card>Попыток пока не было.</Card>
          ) : (
            <Card pad={0}>
              <Table
                caption="История попыток"
                columns={['Попытка', 'Завершена', 'Результат', 'Время', 'Итог', '']}
                rows={rows}
              />
            </Card>
          )}
        </section>
      </div>
    </StudentLayout>
  )
}
