import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import * as attemptsApi from '../../api/attempts'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import StudentLayout from '../../components/StudentLayout'
import Table from '../../components/Table'
import Tag from '../../components/Tag'
import { useStudentData } from '../../context/useStudentData'
import { formatClock, plural } from '../../utils/format'
import { continuePath, flattenModules, itemPath } from '../../utils/learning'
import { formatAway, formatClockTime, formatDateTime, isInvalidating, violationLabel } from '../../utils/proctoring'
import NotFoundPage from '../NotFoundPage'
import AttemptReview from './AttemptReview'
import TestRulesDialog from './TestRulesDialog'
import TestRunner from './TestRunner'
import './TestPage.css'

const EMPTY = '—'

/** Число или «—»: сервер не отдаёт студенту балл недействительной попытки (null). */
const numOrDash = (value) => (value === null || value === undefined ? EMPTY : value)
const percentOrDash = (value) => (value === null || value === undefined ? EMPTY : `${value}%`)
const scoreLine = (attempt) =>
  attempt.correct === null || attempt.correct === undefined
    ? EMPTY
    : `${attempt.correct} / ${numOrDash(attempt.total)} (${percentOrDash(attempt.score)})`

export default function TestPage() {
  const { courseId, testId } = useParams()
  return <TestScreen key={`${courseId}/${testId}`} courseId={courseId} testId={testId} />
}

function TestScreen({ courseId, testId }) {
  const { loadCourseDetail, reload: reloadStudent } = useStudentData()
  const numCourseId = /^\d+$/.test(String(courseId ?? '')) ? Number(courseId) : null
  const numTestId = /^\d+$/.test(String(testId ?? '')) ? Number(testId) : null
  const requestKey = numCourseId && numTestId ? `${numCourseId}:${numTestId}` : null

  const [state, setState] = useState({
    key: null,
    courseView: null,
    testData: null,
    courseError: null,
    testError: null,
  })
  const [view, setView] = useState({ stage: 'intro' })
  const [rulesOpen, setRulesOpen] = useState(false)
  const [actionError, setActionError] = useState('')
  const [starting, setStarting] = useState(false)
  const [loadingAttemptId, setLoadingAttemptId] = useState(null)

  const loadAll = useCallback(async () => {
    if (!numCourseId || !numTestId) return
    const [courseRes, testRes] = await Promise.allSettled([
      loadCourseDetail(numCourseId, { force: true }),
      attemptsApi.getTest(numTestId),
    ])
    setState({
      key: `${numCourseId}:${numTestId}`,
      courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
      courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
      testData: testRes.status === 'fulfilled' ? testRes.value : null,
      testError: testRes.status === 'rejected' ? testRes.reason : null,
    })
  }, [numCourseId, numTestId, loadCourseDetail])

  useEffect(() => {
    if (!requestKey) return undefined
    let active = true
    Promise.allSettled([
      loadCourseDetail(numCourseId),
      attemptsApi.getTest(numTestId),
    ]).then(([courseRes, testRes]) => {
      if (!active) return
      setState({
        key: requestKey,
        courseView: courseRes.status === 'fulfilled' ? courseRes.value : null,
        courseError: courseRes.status === 'rejected' ? courseRes.reason : null,
        testData: testRes.status === 'fulfilled' ? testRes.value : null,
        testError: testRes.status === 'rejected' ? testRes.reason : null,
      })
    })
    return () => {
      active = false
    }
  }, [requestKey, numCourseId, numTestId, loadCourseDetail])

  if (!requestKey) return <NotFoundPage />

  if (state.key !== requestKey) {
    return (
      <StudentLayout>
        <p role="status">Загружаем тест…</p>
      </StudentLayout>
    )
  }

  if (state.courseError?.code === 'NOT_ENROLLED') return <Navigate to="/my-courses" replace />
  if (state.courseError?.status === 404 || state.testError?.status === 404) return <NotFoundPage />

  if (state.courseError?.code === 'COURSE_BLOCKED' || state.testError?.code === 'COURSE_BLOCKED') {
    return (
      <StudentLayout>
        <Card>
          <p>Доступ к материалам курса временно ограничен администратором.</p>
          <Button to="/my-courses">К моим курсам</Button>
        </Card>
      </StudentLayout>
    )
  }

  if ((state.courseError || state.testError) && state.testError?.code !== 'MODULE_LOCKED') {
    const err = state.testError ?? state.courseError
    return (
      <StudentLayout>
        <Card>
          <p>{err?.message ?? 'Не удалось загрузить тест.'}</p>
          <Button kind="secondary" size="sm" onClick={loadAll}>
            Повторить
          </Button>
        </Card>
      </StudentLayout>
    )
  }

  const courseView = state.courseView
  const testData = state.testData
  const course = courseView?.course
  const modules = courseView?.modules ?? []
  const flat = flattenModules(modules)
  const itemIndex = flat.findIndex((i) => i.type === 'test' && i.id === numTestId)
  const treeItem = itemIndex >= 0 ? flat[itemIndex] : null

  if (!course || (!testData && !treeItem)) return <NotFoundPage />

  const locked = state.testError?.code === 'MODULE_LOCKED' || Boolean(treeItem?.locked)
  const test = testData?.test ?? treeItem
  const attempts = testData?.attempts ?? []
  const inProgress = attempts.find((a) => a.status === 'in_progress') ?? null
  const finishedAttempts = attempts.filter((a) => a.status !== 'in_progress')
  const used = testData?.used ?? finishedAttempts.length
  const maxAttempts = test.maxAttempts ?? 3
  const left = testData?.left ?? Math.max(0, maxAttempts - used)
  const passed = Boolean(testData?.passed ?? treeItem?.passed)
  const questionsCount = test.questionsCount ?? treeItem?.questionsCount ?? 0
  const passingScore = test.passingScore ?? 60
  const timeLimitMin = test.timeLimitMin ?? 20
  const passCount = questionsCount ? Math.ceil((passingScore / 100) * questionsCount) : null
  // зачтённый тест повторно пройти нельзя
  const canStart = !passed && !locked && questionsCount > 0 && (Boolean(inProgress) || left > 0)

  const handleStart = async () => {
    if (starting) return
    setActionError('')
    setStarting(true)
    try {
      const started = await attemptsApi.startAttempt(numTestId)
      setRulesOpen(false)
      setView({
        stage: 'run',
        attempt: started.attempt,
        questions: started.questions,
        test: started.test,
      })
    } catch (err) {
      setRulesOpen(false)
      setActionError(err instanceof Error ? err.message : 'Не удалось начать попытку')
    } finally {
      setStarting(false)
    }
  }

  const handleSaveAnswer = async (answerList) => {
    if (!view.attempt?.id) return
    try {
      await attemptsApi.saveAnswers(view.attempt.id, answerList)
    } catch {
      // фоновое автосохранение: финальный POST /finish передаст все ответы повторно
    }
  }

  const handleViolation = async (event) => {
    if (!view.attempt?.id) return
    try {
      await attemptsApi.recordViolation(view.attempt.id, event)
    } catch {
      // игнорируем сетевые сбои прокторинга, не ломая прохождение
    }
  }

  const handleFinish = async (finalAnswers) => {
    const result = await attemptsApi.finishAttempt(view.attempt.id, finalAnswers)
    await Promise.all([loadAll(), reloadStudent()])
    setView({ stage: 'result', result })
  }

  const openAttemptReview = async (attemptId) => {
    if (loadingAttemptId) return
    setActionError('')
    setLoadingAttemptId(attemptId)
    try {
      const result = await attemptsApi.getAttempt(attemptId)
      setView({ stage: 'result', result })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось загрузить разбор попытки')
    } finally {
      setLoadingAttemptId(null)
    }
  }

  if (view.stage === 'run') {
    const activeTest = view.test ?? test
    const qCount = view.questions.length
    const activePassCount = Math.ceil(((activeTest.passingScore ?? passingScore) / 100) * qCount)
    return (
      <TestRunner
        title={activeTest.title}
        attempt={view.attempt}
        attemptNo={view.attempt.n}
        maxAttempts={activeTest.maxAttempts ?? maxAttempts}
        questions={view.questions}
        limitMin={activeTest.timeLimitMin ?? timeLimitMin}
        passCount={activePassCount}
        onSaveAnswer={handleSaveAnswer}
        onFinish={handleFinish}
        onViolation={handleViolation}
      />
    )
  }

  const breadcrumb = (
    <nav className="crumbs" aria-label="Навигация по разделам">
      <Link to="/tests">Тесты</Link> / {course.title} / {treeItem?.moduleTitle ?? ''}
    </nav>
  )

  const next = itemIndex >= 0 ? flat[itemIndex + 1] ?? null : null
  const nextOpen = next && !next.locked && next.status !== 'locked' ? next : null

  const completion = (attempt, violations = [], { last = false } = {}) => {
    const invalid = Boolean(attempt.invalid)
    const leaves = violations.filter((item) => isInvalidating(item.type)).length
    return (
      <section className="done" aria-labelledby="done-title">
        <h2 id="done-title" className="done__title">
          Тест завершён
        </h2>
        <p className="done__status">
          <span className={invalid ? 'done__state done__state--bad' : 'done__state'}>
            {invalid ? 'Не засчитан' : 'Сдано'}
          </span>
          {' · '}
          {formatDateTime(attempt.finishedAt)}
          {last ? ' · последняя попытка' : ''}
        </p>
        <p className="done__sum">
          {invalid
            ? 'Балл не учитывается.'
            : `Правильных ответов: ${numOrDash(attempt.correct)} из ${numOrDash(attempt.total)} (${percentOrDash(attempt.score)}). ${attempt.passed ? 'Попытка зачтена.' : `Не зачтено: нужно не меньше ${passingScore}%.`}`}
        </p>
        {invalid && (
          <>
            <p className="done__sum">
              {attempt.invalidReason || 'Нарушение правил: уход со страницы теста'}
              {leaves > 0 ? ` (${leaves} ${plural(leaves, 'раз', 'раза', 'раз')})` : ''}.
            </p>
            {violations.length > 0 && (
              <div className="done__list">
                <div className="done__list-title">Нарушения</div>
                <ul aria-label="Нарушения">
                  {violations.map((item) => (
                    <li key={item.id ?? `${item.type}-${item.at}`}>
                      <span className="done__time">{formatClockTime(item.at)}</span>
                      <span>{violationLabel(item.type)}</span>
                      {item.durationAwayMs !== null && item.durationAwayMs !== undefined && (
                        <span className="done__away">вне страницы {formatAway(item.durationAwayMs)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {attempt.status === 'timed_out' && <p className="done__sum">Время вышло — тест завершён автоматически.</p>}
        <p className="done__note">Ответы отправлены, изменить их нельзя.</p>
        <div className="done__actions">
          <Button to={continuePath(numCourseId, courseView)}>Вернуться к курсу</Button>
          {nextOpen && (
            <Button kind="secondary" to={itemPath(numCourseId, nextOpen)}>
              К следующему материалу
            </Button>
          )}
        </div>
      </section>
    )
  }

  const rulesDialog = rulesOpen && canStart && (
    <TestRulesDialog
      title={test.title}
      facts={[
        `Вопросов: ${questionsCount}`,
        `Время: ${timeLimitMin} мин`,
        `Попытка ${used + 1} из ${maxAttempts}`,
        `Проходной балл: ${passingScore}%`,
      ]}
      onCancel={() => !starting && setRulesOpen(false)}
      onConfirm={handleStart}
    />
  )

  if (view.stage === 'result') {
    const { attempt, questions, reviewAvailable, violations } = view.result
    const resTest = view.result.test ?? test
    const resPassing = resTest.passingScore ?? passingScore
    const resLimit = resTest.timeLimitMin ?? timeLimitMin
    const resMax = resTest.maxAttempts ?? maxAttempts
    const resLeft = Math.max(0, resMax - used)

    const stats = [
      { value: `${numOrDash(attempt.correct)} / ${numOrDash(attempt.total)}`, label: 'правильных ответов', tone: 'dark' },
      { value: percentOrDash(attempt.score), label: `проходной порог — ${resPassing}%`, tone: 'paper' },
      { value: formatClock(attempt.durationSec ?? 0), label: `из ${formatClock(resLimit * 60)} минут`, tone: 'paper' },
      attempt.invalid
        ? { value: 'Не засчитан', label: 'нарушение правил', tone: 'truffle' }
        : attempt.passed
          ? { value: 'Зачтено', label: 'попытка засчитана', tone: 'flame' }
          : { value: 'Не зачтено', label: `нужно не меньше ${resPassing}%`, tone: 'truffle' },
    ]

    return (
      <StudentLayout>
        {breadcrumb}
        <PageHeader
          title={`Результат: ${test.title.charAt(0).toLowerCase()}${test.title.slice(1)}`}
          sub={`${course.title} · попытка ${attempt.n} из ${resMax} · завершена ${formatDateTime(attempt.finishedAt)}`}
          right={
            resLeft > 0 && !passed && !attempt.passed ? (
              <Button kind="secondary" onClick={() => setRulesOpen(true)}>
                Пройти тест ещё раз (осталось {resLeft})
              </Button>
            ) : null
          }
        />

        {completion(attempt, violations)}

        <div className="stats">
          {stats.map((stat) => (
            <div key={stat.label} className={`stats__cell stats__cell--${stat.tone}`}>
              <div className="stats__value">{stat.value}</div>
              <div className="stats__label">{stat.label}</div>
            </div>
          ))}
        </div>

        <AttemptReview
          questions={questions}
          reviewAvailable={Boolean(reviewAvailable)}
          invalid={Boolean(attempt.invalid)}
          passPercent={resPassing}
        />
        {rulesDialog}
      </StudentLayout>
    )
  }

  const lastAttempt = finishedAttempts[finishedAttempts.length - 1] ?? null
  const rows = finishedAttempts.map((attempt) => [
    `Попытка ${attempt.n}`,
    formatDateTime(attempt.finishedAt),
    scoreLine(attempt),
    formatClock(attempt.durationSec ?? 0),
    <Tag key="s" tone={attempt.passed ? 'blue' : 'truffle'}>
      {attempt.invalid ? 'Не засчитан' : attempt.passed ? 'Зачтено' : 'Не зачтено'}
    </Tag>,
    <Button
      key="b"
      kind="ghost"
      size="sm"
      disabled={loadingAttemptId === attempt.id}
      onClick={() => openAttemptReview(attempt.id)}
    >
      {loadingAttemptId === attempt.id ? 'Открываем…' : 'Разбор'}
    </Button>,
  ])

  const rules = [
    { label: 'Вопросов', value: questionsCount || '—' },
    { label: 'Время', value: `${timeLimitMin} минут` },
    { label: 'Проходной балл', value: passCount ? `${passCount} из ${questionsCount} (${passingScore}%)` : `${passingScore}%` },
    { label: 'Попытки', value: `использовано ${used} из ${maxAttempts}` },
  ]

  return (
    <StudentLayout>
      {breadcrumb}
      <PageHeader
        title={test.title}
        sub={course.title}
        right={
          passed ? (
            <Tag tone="blue">Тест зачтён</Tag>
          ) : locked ? (
            <Tag tone="truffle">Модуль закрыт</Tag>
          ) : null
        }
      />

      {actionError && (
        <p className="notice notice--danger" role="alert">
          {actionError}
        </p>
      )}

      {lastAttempt && completion(lastAttempt, [], { last: true })}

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
            После завершения попытки появится результат. Подробный разбор ошибок и правильные ответы откроются
            после зачтённой попытки. Таймер запускается сразу после старта и не останавливается, пока вы не
            завершите тест.
          </p>

          <div className="test__start">
            {passed ? (
              <p className="test__note">Тест пройден. Повторное прохождение недоступно.</p>
            ) : locked ? (
              <p className="test__note">Модуль пока закрыт: завершите предыдущие уроки и тесты.</p>
            ) : questionsCount === 0 ? (
              <p className="test__note">Вопросы к этому тесту ещё не опубликованы.</p>
            ) : inProgress ? (
              <Button onClick={handleStart} disabled={starting}>
                {starting ? 'Открываем…' : `Продолжить попытку ${inProgress.n} из ${maxAttempts}`}
              </Button>
            ) : left === 0 ? (
              <p className="test__note">Все попытки использованы.</p>
            ) : (
              <Button onClick={() => setRulesOpen(true)} disabled={!canStart || starting}>
                Начать тест, попытка {used + 1} из {maxAttempts}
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
      {rulesDialog}
    </StudentLayout>
  )
}
