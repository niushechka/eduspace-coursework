import Card from '../../components/Card'
import CopyGuard from '../../components/CopyGuard'
import Eyebrow from '../../components/Eyebrow'
import SectionTitle from '../../components/SectionTitle'
import { pluralize } from '../../utils/format'

const joinSelected = (options = []) => {
  const chosen = options.filter((o) => o.selected).map((o) => o.text)
  return chosen.length ? chosen.join(', ') : 'Нет ответа'
}

const joinCorrect = (options = []) => {
  const rights = options.filter((o) => o.isCorrect).map((o) => o.text)
  return rights.length ? rights.join(', ') : '—'
}

/**
 * Разбор попытки строго по данным сервера:
 * - invalid: вопросы и ответы скрыты (попытка не засчитана из‑за нарушения правил);
 * - reviewAvailable === true (есть зачтённая попытка): ошибки с верным ответом и пояснением;
 * - reviewAvailable === false: только ответы студента, без правильных ответов, пояснений и пометок верно/неверно.
 */
export default function AttemptReview({ questions = [], reviewAvailable = false, invalid = false, passPercent }) {
  if (invalid) {
    return (
      <CopyGuard className="review">
        <SectionTitle>Разбор ответов</SectionTitle>
        <Card>
          Попытка не будет засчитана из‑за нарушения правил. Просмотр вопросов и ответов недоступен.
        </Card>
      </CopyGuard>
    )
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    return (
      <CopyGuard className="review">
        <SectionTitle>Разбор ответов</SectionTitle>
        <Card>Разбор для этой попытки недоступен.</Card>
      </CopyGuard>
    )
  }

  if (!reviewAvailable) {
    return (
      <CopyGuard className="review">
        <SectionTitle>Ваши ответы</SectionTitle>
        <p className="review__hint" role="status">
          Правильные ответы станут доступны после сдачи теста с проходным баллом ({passPercent}%).
        </p>
        <ol className="mistakes">
          {questions.map((question, index) => (
            <li key={question.id ?? index}>
              <Card>
                <div className="mistake">
                  <span className="mistake__num">№{index + 1}</span>
                  <div className="mistake__body">
                    <h3 className="mistake__q">{question.text}</h3>
                    <div className="mistake__answers">
                      <div>
                        <Eyebrow>Ваш ответ</Eyebrow>
                        <div className="review__answer">{joinSelected(question.options)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      </CopyGuard>
    )
  }

  const mistakes = questions
    .map((q, index) => ({ ...q, number: index + 1 }))
    .filter((q) => q.correct === false)

  return (
    <CopyGuard className="review">
      <SectionTitle right={<Eyebrow>{pluralize(mistakes.length, 'ошибка', 'ошибки', 'ошибок')}</Eyebrow>}>
        Разбор ошибок
      </SectionTitle>
      {mistakes.length === 0 ? (
        <Card>Ошибок нет — все ответы верные.</Card>
      ) : (
        <ol className="mistakes">
          {mistakes.map((q) => (
            <li key={q.id ?? q.number}>
              <Card>
                <div className="mistake">
                  <span className="mistake__num">№{q.number}</span>
                  <div className="mistake__body">
                    <h3 className="mistake__q">{q.text}</h3>
                    <div className="mistake__answers">
                      <div>
                        <Eyebrow color="var(--truffle)">Ваш ответ</Eyebrow>
                        <div className="mistake__wrong">{joinSelected(q.options)}</div>
                      </div>
                      <div>
                        <Eyebrow color="var(--blue)">Правильный ответ</Eyebrow>
                        <div className="mistake__right">{joinCorrect(q.options)}</div>
                      </div>
                    </div>
                    {q.explanation && <p className="mistake__explain">{q.explanation}</p>}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </CopyGuard>
  )
}
