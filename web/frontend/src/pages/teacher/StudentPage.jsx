import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import * as teacherApi from '../../api/teacher'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { plural, pluralize } from '../../utils/format'
import {
  INVALID_STATUS,
  formatAway,
  formatClockTime,
  formatDateTime,
  isInvalidating,
  violationLabel,
} from '../../utils/proctoring'
import { EXCELLENT_AVG, LAGGING_AVG, formatScore, submissionStatusMeta } from '../../utils/teacher'
import './StudentPage.css'

/** Секунды → «7 мин 12 с». */
function formatSpent(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return '—'
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds} с`
  return seconds === 0 ? `${minutes} мин` : `${minutes} мин ${seconds} с`
}

function formatDateShort(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

const STATUS_TEXT = { low: 'Отстаёт', top: 'Отличник' }

function NotFound({ title, text }) {
  return (
    <TeacherLayout>
      <Card className="sp__empty">
        <h1 className="sp__empty-title">{title}</h1>
        <p className="sp__empty-text">{text}</p>
        <Button kind="dark" to="/teacher/students">
          Назад к студентам
        </Button>
      </Card>
    </TeacherLayout>
  )
}

/** Динамика результатов по попыткам: столбики процента и пунктир проходного порога. */
function Trend({ attempts, passPercent }) {
  const summary = attempts.map((attempt) => `попытка ${attempt.n} — ${attempt.score ?? 0}%`).join(', ')
  return (
    <div className="trend">
      <div className="trend__title">Динамика по попыткам</div>
      <div className="trend__plot" role="img" aria-label={`Динамика: ${summary}; проходной порог ${passPercent}%`}>
        <span className="trend__pass" style={{ bottom: `${passPercent}%` }} aria-hidden="true" />
        {attempts.map((attempt) => {
          const pct = attempt.score ?? 0
          return (
            <div key={attempt.n} className="trend__col" aria-hidden="true">
              <span className="trend__value">{pct}%</span>
              <div
                className={attempt.passed ? 'trend__bar' : 'trend__bar trend__bar--low'}
                style={{ height: `${Math.max(pct, 2)}%` }}
              />
            </div>
          )
        })}
      </div>
      <div className="trend__labels" aria-hidden="true">
        {attempts.map((attempt) => (
          <span key={attempt.n}>№{attempt.n}</span>
        ))}
      </div>
      <div className="trend__note">Пунктир — проходной порог ({passPercent}%)</div>
    </div>
  )
}

/** Разбор попытки по вопросам: ответ студента, верный ответ, пояснение. */
function AttemptBreakdown({ test, attempt }) {
  const wrong = (attempt.total ?? 0) - (attempt.correct ?? 0)
  return (
    <div className="breakdown">
      <h4 className="breakdown__title">Попытка {attempt.n}: разбор по вопросам</h4>
      <p className="breakdown__sum">
        Верно {attempt.correct} из {attempt.total}
        {wrong > 0 ? ` · неверно ${wrong}` : ' · без ошибок'} · на тест ушло {formatSpent(attempt.durationSec)}
      </p>
      <ol className="qlist">
        {test.questions.map((question, index) => {
          const answer = (attempt.answers ?? []).find((item) => item.questionId === question.id)
          const picked = answer?.selected ?? []
          const explain = question.explanation ?? question.explain
          return (
            <li key={question.id} className={answer?.correct ? 'q q--ok' : 'q q--bad'}>
              <div className="q__head">
                <span className="q__num">{index + 1}</span>
                <p className="q__text">
                  {question.text}
                  {question.kind === 'multiple' && <span className="q__kind"> · несколько верных ответов</span>}
                </p>
                <span className="q__meta">
                  <span className={answer?.correct ? 'q__verdict q__verdict--ok' : 'q__verdict q__verdict--bad'}>
                    {answer?.correct ? 'Верно' : 'Неверно'}
                  </span>
                  <span className="q__time">{formatSpent(answer?.timeSec ?? 0)}</span>
                </span>
              </div>
              <ul className="q__options">
                {question.options.map((option) => {
                  const isPicked = picked.includes(option.id)
                  const classes = ['qo']
                  if (isPicked) classes.push(option.correct ? 'qo--picked-ok' : 'qo--picked-bad')
                  else if (option.correct) classes.push('qo--right')
                  return (
                    <li key={option.id} className={classes.join(' ')}>
                      <span className="qo__text">{option.text}</span>
                      <span className="qo__tags">
                        {isPicked && <span className="qo__tag">Ответ студента</span>}
                        {option.correct && <span className="qo__tag qo__tag--right">Верный ответ</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {explain && <p className="q__explain">Пояснение: {explain}</p>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Таймлайн нарушений одной попытки: время, тип, длительность отсутствия, номер вопроса. */
function ViolationTimeline({ attempt }) {
  const events = attempt.violations ?? []
  return (
    <div className="viol">
      <h4 className="viol__title">
        {attempt.invalid ? INVALID_STATUS : 'Предупреждения во время попытки'} · {formatDateTime(attempt.startedAt)}
      </h4>
      <p className="viol__sum">
        {attempt.invalid
          ? 'Студент покидал страницу теста: попытка не засчитана независимо от баллов и не учитывается в прогрессе.'
          : 'Попытка действительна: зафиксированы только попытки копирования.'}{' '}
        Событий: {events.length}.
      </p>
      <ol className="viol__list">
        {events.map((event) => (
          <li
            key={event.id ?? `${event.type}-${event.at}`}
            className={isInvalidating(event.type) ? 'viol__item viol__item--bad' : 'viol__item'}
          >
            <span className="viol__time">{formatClockTime(event.at)}</span>
            <span className="viol__type">{violationLabel(event.type)}</span>
            <span className="viol__meta">
              {isInvalidating(event.type) ? 'нарушение' : 'предупреждение'}
              {Number.isInteger(event.atQuestionIndex) && ` · вопрос ${event.atQuestionIndex + 1}`}
              {event.durationAwayMs !== null && event.durationAwayMs !== undefined && ` · вне страницы ${formatAway(event.durationAwayMs)}`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Сворачиваемая карточка теста с попытками. */
function TestCard({ test, open, onToggle, pickedN, onPick }) {
  const attempts = test.attempts ?? []
  const violationsCount = attempts.reduce((sum, a) => sum + (a.violations?.length ?? 0), 0)
  const total = test.questions.length
  const passPercent = test.passingScore ?? 60
  const passCount = total ? Math.ceil((passPercent / 100) * total) : 0

  const validAttempts = attempts.filter((a) => !a.invalid && a.status !== 'in_progress')
  const best = validAttempts.reduce((acc, a) => (!acc || a.correct > acc.correct ? a : acc), null)
  const selected = attempts.find((a) => a.n === pickedN) ?? attempts[attempts.length - 1] ?? null

  const panelId = `sp-test-panel-${test.id}`
  const buttonId = `sp-test-button-${test.id}`

  return (
    <li className="stest">
      <h3 className="stest__heading">
        <button
          type="button"
          id={buttonId}
          className="stest__toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className="stest__chev" aria-hidden="true" />
          <span className="stest__name">
            {test.title}
            <span className="stest__sub">
              {pluralize(total, 'вопрос', 'вопроса', 'вопросов')} · проходной балл {passCount} из {total} ({passPercent}%)
            </span>
          </span>
          <span className="stest__result">
            {best ? (
              <>
                <span className="stest__best">
                  {best.correct} из {best.total} · {best.score}%
                </span>
                <Tag tone={best.passed ? 'blue' : 'truffle'}>{best.passed ? 'Зачтено' : 'Не зачтено'}</Tag>
                <span className="stest__count">{pluralize(attempts.length, 'попытка', 'попытки', 'попыток')}</span>
              </>
            ) : attempts.length === 0 ? (
              <Tag>Не приступал</Tag>
            ) : (
              <Tag tone="truffle">Не засчитан</Tag>
            )}
            {violationsCount > 0 && <span className="stest__viol">Нарушение: {violationsCount}</span>}
          </span>
        </button>
      </h3>
      <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!open} className="stest__panel">
        {total === 0 && <p className="sp__note">В тесте пока нет вопросов.</p>}
        {total > 0 && attempts.length === 0 && (
          <p className="sp__note">Студент ещё не приступал к этому тесту.</p>
        )}
        {selected && (
          <>
            <div className={attempts.length > 1 ? 'stest__top stest__top--with-trend' : 'stest__top'}>
              <div className="sp__scroll">
                <table className="atable">
                  <caption className="visually-hidden">Попытки теста «{test.title}»</caption>
                  <thead>
                    <tr>
                      <th scope="col">№</th>
                      <th scope="col">Дата и время</th>
                      <th scope="col">Длительность</th>
                      <th scope="col">Результат</th>
                      <th scope="col">Статус</th>
                      <th scope="col">
                        <span className="visually-hidden">Действие</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {attempts.map((attempt) => {
                      const active = attempt.n === selected?.n
                      const vCount = attempt.violations?.length ?? 0
                      return (
                        <tr key={attempt.id} className={active ? 'atable__row atable__row--active' : 'atable__row'}>
                          <td className="atable__num">{attempt.n}</td>
                          <td>{formatDateTime(attempt.finishedAt ?? attempt.startedAt)}</td>
                          <td>{formatSpent(attempt.durationSec)}</td>
                          <td className="atable__score">
                            {attempt.correct} из {attempt.total} · {attempt.score ?? 0}%
                          </td>
                          <td>
                            <Tag tone={attempt.invalid ? 'truffle' : attempt.passed ? 'blue' : 'truffle'}>
                              {attempt.invalid ? 'Не засчитан' : attempt.passed ? 'Зачтено' : 'Не зачтено'}
                            </Tag>
                            {vCount > 0 && <span className="stest__viol">Нарушение: {vCount}</span>}
                          </td>
                          <td className="atable__act">
                            <button
                              type="button"
                              className="tbtn"
                              aria-pressed={active}
                              aria-label={`Разбор попытки ${attempt.n}`}
                              onClick={() => onPick(attempt.n)}
                            >
                              {active ? 'Открыта' : 'Разбор'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {attempts.length > 1 && <Trend attempts={attempts} passPercent={passPercent} />}
            </div>
            {(selected.violations?.length ?? 0) > 0 && <ViolationTimeline attempt={selected} />}
            <AttemptBreakdown test={test} attempt={selected} />
          </>
        )}
      </div>
    </li>
  )
}

export default function StudentPage() {
  const { studentId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const numStudentId = /^\d+$/.test(String(studentId ?? '')) ? Number(studentId) : null

  const [state, setState] = useState({ id: null, data: null, error: null })
  const [openState, setOpenState] = useState({})
  const [pickedState, setPickedState] = useState({})

  useEffect(() => {
    if (!numStudentId) return undefined
    let active = true
    teacherApi
      .getStudentDetail(numStudentId)
      .then((res) => {
        if (active) setState({ id: numStudentId, data: res, error: null })
      })
      .catch((err) => {
        if (active) setState({ id: numStudentId, data: null, error: err })
      })
    return () => {
      active = false
    }
  }, [numStudentId])

  if (!numStudentId) {
    return <NotFound title="Студент не найден" text="Такого студента нет среди ваших курсов — возможно, ссылка устарела." />
  }

  if (state.id !== numStudentId) {
    return (
      <TeacherLayout>
        <Card>
          <span role="status">Загружаем профиль студента…</span>
        </Card>
      </TeacherLayout>
    )
  }

  if (state.error || !state.data) {
    return (
      <NotFound
        title={state.error?.status === 404 ? 'Студент не найден' : 'Не удалось загрузить данные'}
        text={state.error?.message || 'Такого студента нет среди ваших курсов — возможно, ссылка устарела.'}
      />
    )
  }

  const { student, courses } = state.data
  const requestedCourseId = Number(searchParams.get('course'))
  const currentEntry =
    courses.find((c) => c.course.id === requestedCourseId) ?? courses[0] ?? null

  const course = currentEntry?.course ?? null
  const enrollment = currentEntry?.enrollment ?? null
  const progress = currentEntry?.progress ?? { percent: 0 }
  const grades = currentEntry?.grades ?? {}
  const avg = currentEntry?.avg ?? null
  const status = currentEntry?.avgStatus ?? null
  const tests = currentEntry?.tests ?? []
  const homeworks = currentEntry?.homeworks ?? []

  const gradedCount = Object.keys(grades).length
  const avgHint = status === 'low' ? `Отстаёт — средний балл ниже ${LAGGING_AVG}` : status === 'top' ? `Отличник — средний балл от ${EXCELLENT_AVG}` : ''
  const avgTitle =
    avg === null ? undefined : [avgHint, `По ${gradedCount} ${plural(gradedCount, 'работе', 'работам', 'работам')}`].filter(Boolean).join(' · ')

  const hwRows = homeworks.map((hw) => {
    const subs = hw.submissions ?? []
    const last = subs[subs.length - 1] ?? null
    const gradeObj = grades[`homework:${hw.id}`]
    const score = gradeObj?.score ?? last?.grade ?? null
    const meta = last ? submissionStatusMeta[last.status] : gradeObj ? submissionStatusMeta.accepted : null
    return { hw, submission: last, score, meta }
  })
  const hwDone = homeworks.filter((hw) => Boolean(grades[`homework:${hw.id}`])).length

  const gradedTests = tests.filter((t) => (t.attempts?.length ?? 0) > 0)
  const countedTests = tests.filter((t) => (t.questions?.length ?? 0) > 0)
  const attemptsTotal = tests.reduce((sum, t) => sum + (t.attempts?.length ?? 0), 0)
  const totalViolations = tests.reduce(
    (sum, t) => sum + t.attempts.reduce((s, a) => s + (a.violations?.length ?? 0), 0),
    0,
  )

  const defaultOpen = [
    ...(gradedTests.length ? [gradedTests[gradedTests.length - 1].id] : []),
  ]
  const openIds = course ? (openState[course.id] ?? defaultOpen) : []
  const toggleTest = (testId) =>
    setOpenState((prev) => ({
      ...prev,
      [course.id]: openIds.includes(testId) ? openIds.filter((id) => id !== testId) : [...openIds, testId],
    }))
  const pickAttempt = (testId, n) => setPickedState((prev) => ({ ...prev, [`${course.id}/${testId}`]: n }))

  const courseQuery = course ? `?course=${course.id}` : ''
  const stats = [
    { value: avg === null ? '—' : formatScore(avg), label: 'средний балл (из 10)', tone: status, title: avgTitle },
    { value: `${hwDone} из ${homeworks.length}`, label: 'выполнено домашних заданий' },
    { value: `${gradedTests.length} из ${countedTests.length}`, label: 'пройдено тестов' },
    { value: String(attemptsTotal), label: 'попыток в тестах всего' },
    ...(totalViolations > 0 ? [{ value: String(totalViolations), label: 'нарушений за тесты', tone: 'viol' }] : []),
  ]

  return (
    <TeacherLayout>
      <div className="sp__top">
        <nav className="sp__crumbs" aria-label="Хлебные крошки">
          <Link to="/teacher/students">Студенты</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{student.name}</span>
        </nav>
        <div className="sp__actions">
          <Button kind="secondary" size="sm" to="/teacher/students">
            Назад к студентам
          </Button>
          {course && (
            <Button kind="secondary" size="sm" to={`/teacher/gradebook${courseQuery}`}>
              Журнал курса
            </Button>
          )}
        </div>
      </div>

      <Card className="sp__head">
        <div className="sp__who">
          <Avatar name={student.name} size={64} tone={student.id} />
          <div className="sp__who-text">
            <h1 className="sp__name">
              {student.name}
              {status && <span className="visually-hidden"> — {STATUS_TEXT[status].toLowerCase()}</span>}
            </h1>
            <div className="sp__email">{student.email}</div>
          </div>
        </div>

        {course ? (
          <dl className="sp__facts">
            <div className="sp__fact sp__fact--course">
              <dt>Курс</dt>
              <dd>
                {courses.length > 1 ? (
                  <Select
                    aria-label="Курс"
                    value={String(course.id)}
                    options={courses.map((item) => ({ value: String(item.course.id), label: item.course.title }))}
                    onChange={(event) => setSearchParams({ course: event.target.value }, { replace: true })}
                  />
                ) : (
                  course.title
                )}
                {enrollment?.status === 'expelled' && <Tag tone="truffle">Исключён с курса</Tag>}
              </dd>
            </div>
            <div className="sp__fact">
              <dt>Средний балл</dt>
              <dd
                className={status ? `sp__avg sp__avg--${status}` : 'sp__avg'}
                title={avgTitle}
              >
                {avg === null ? '—' : formatScore(avg)}
              </dd>
            </div>
            <div className="sp__fact">
              <dt>Прогресс по курсу</dt>
              <dd className="sp__progress">
                <ProgressBar value={progress.percent} label={`Прогресс: ${student.name}`} />
                <span>{progress.percent}%</span>
              </dd>
            </div>
            <div className="sp__fact">
              <dt>Запись</dt>
              <dd>
                {enrollment?.status === 'completed'
                  ? 'Курс завершён'
                  : enrollment?.status === 'expelled'
                    ? 'Исключён'
                    : enrollment?.status === 'pending'
                      ? 'Заявка на рассмотрении'
                      : 'Активен'}
                {enrollment?.joinedAt && (
                  <span className="sp__fact-sub">записан(а) {formatDateShort(enrollment.joinedAt)}</span>
                )}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="sp__note">Студент пока не записан ни на один из ваших курсов.</p>
        )}
      </Card>

      {course && (
        <>
          <SectionTitle>Сводка</SectionTitle>
          <div className={stats.length > 4 ? 'sp__stats sp__stats--5' : 'sp__stats'}>
            {stats.map((stat) => (
              <div key={stat.label} className="sp__stat">
                <div className={stat.tone ? `sp__stat-value sp__stat-value--${stat.tone}` : 'sp__stat-value'} title={stat.title}>
                  {stat.value}
                </div>
                <div className="sp__stat-label">{stat.label}</div>
              </div>
            ))}
          </div>

          <SectionTitle right={<Eyebrow>{pluralize(countedTests.length, 'тест', 'теста', 'тестов')}</Eyebrow>}>Тесты</SectionTitle>
          {tests.length === 0 ? (
            <Card className="sp__note">В курсе нет тестов.</Card>
          ) : (
            <ul className="sp__tests" aria-label="Тесты курса">
              {tests.map((test) => (
                <TestCard
                  key={`${course.id}/${test.id}`}
                  test={test}
                  open={openIds.includes(test.id)}
                  onToggle={() => toggleTest(test.id)}
                  pickedN={pickedState[`${course.id}/${test.id}`]}
                  onPick={(n) => pickAttempt(test.id, n)}
                />
              ))}
            </ul>
          )}

          <SectionTitle right={<Eyebrow>{homeworks.length} заданий</Eyebrow>}>Домашние задания</SectionTitle>
          {hwRows.length === 0 ? (
            <Card className="sp__note">В курсе нет домашних заданий.</Card>
          ) : (
            <Card pad={0}>
              <div className="sp__scroll">
                <table className="hwtable">
                  <caption className="visually-hidden">Домашние задания студента</caption>
                  <thead>
                    <tr>
                      <th scope="col">Задание</th>
                      <th scope="col">Статус</th>
                      <th scope="col">Оценка</th>
                      <th scope="col">Сдано</th>
                      <th scope="col">
                        <span className="visually-hidden">Действие</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {hwRows.map(({ hw, submission, score, meta }) => (
                      <tr key={hw.id}>
                        <th scope="row" className="hwtable__title">
                          {hw.title}
                        </th>
                        <td>{meta ? <Tag tone={meta.tone}>{meta.label}</Tag> : <Tag>Не сдано</Tag>}</td>
                        <td className="hwtable__score">{score === null ? '—' : `${score} из ${hw.max}`}</td>
                        <td>{submission ? formatDateTime(submission.sentAt) : '—'}</td>
                        <td className="hwtable__act">
                          {submission && (
                            <Link className="sp__link" to={`/teacher/review?work=${submission.id}`}>
                              {submission.status === 'review' ? 'Проверить' : 'Открыть'}
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </TeacherLayout>
  )
}
