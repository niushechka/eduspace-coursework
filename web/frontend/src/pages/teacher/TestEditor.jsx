import { useState } from 'react'
import Button from '../../components/Button'
import Check from '../../components/Check'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { pluralize } from '../../utils/format'
import { questionError, uid, validateTest } from '../../utils/teacher'
import { EditorHead, SaveRow } from './ItemEditors'

const kindOptions = [
  { value: 'single', label: 'Один верный вариант' },
  { value: 'multiple', label: 'Несколько верных вариантов' },
]

const newOption = () => ({ id: uid('o'), text: '', correct: false })

const newQuestion = () => ({
  id: uid('q'),
  text: '',
  kind: 'single',
  explain: '',
  options: [newOption(), newOption()],
})

/** Редактор теста: настройки (время, попытки, проходной балл) и вопросы с вариантами ответов (через API). */
export default function TestEditor({ item, readOnly, onSave, onDelete }) {
  const [values, setValues] = useState({
    title: item.title ?? '',
    timeLimitMin: String(item.timeLimitMin ?? 20),
    maxAttempts: String(item.maxAttempts ?? 3),
    passScore: String(item.passScore ?? 1),
    showExplanations: item.showExplanations ?? true,
  })
  const [questions, setQuestions] = useState(item.questions ?? [])
  const [openId, setOpenId] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const touch = () => setSaved(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    touch()
  }

  const changeQuestions = (updater) => {
    setQuestions(updater)
    setErrors((prev) => ({ ...prev, questions: '', form: '' }))
    touch()
  }

  const updateQuestion = (id, patch) =>
    changeQuestions((list) => list.map((q) => (q.id === id ? { ...q, ...patch } : q)))

  const addQuestion = () => {
    const q = newQuestion()
    changeQuestions((list) => [...list, q])
    setOpenId(q.id)
  }

  const removeQuestion = (id) => {
    changeQuestions((list) => list.filter((q) => q.id !== id))
    if (openId === id) setOpenId(null)
  }

  const changeKind = (q, kind) => {
    let seen = false
    const options = q.options.map((opt) => {
      if (kind === 'single' && opt.correct) {
        if (seen) return { ...opt, correct: false }
        seen = true
      }
      return opt
    })
    updateQuestion(q.id, { kind, options })
  }

  const toggleCorrect = (q, optionId) => {
    const options = q.options.map((opt) => {
      if (q.kind === 'single') return { ...opt, correct: opt.id === optionId }
      return opt.id === optionId ? { ...opt, correct: !opt.correct } : opt
    })
    updateQuestion(q.id, { options })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const draft = { ...values, questions }
    const nextErrors = validateTest(draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      const firstBad = questions.find((q) => nextErrors.questionProblems?.[q.id])
      if (firstBad) setOpenId(firstBad.id)
      setSaved(false)
      return
    }
    setSaving(true)
    try {
      await onSave({
        title: values.title.trim(),
        timeLimitMin: Number(values.timeLimitMin),
        maxAttempts: Number(values.maxAttempts),
        passScore: Number(values.passScore),
        showExplanations: values.showExplanations,
        questions: questions.map((q) => ({
          ...q,
          text: q.text.trim(),
          explain: (q.explain ?? '').trim(),
          options: q.options.map((opt) => ({ ...opt, text: opt.text.trim() })),
        })),
      })
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        timeLimitMin: fields.timeLimitMin ?? '',
        maxAttempts: fields.maxAttempts ?? '',
        passScore: fields.passScore ?? '',
        form: err?.message ?? 'Не удалось сохранить тест',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  const problems = errors.questionProblems ?? {}

  return (
    <form onSubmit={handleSubmit} noValidate>
      <EditorHead
        eyebrow="Редактор теста"
        color="var(--truffle)"
        title={item.title}
        readOnly={readOnly}
        deleteLabel="Удалить тест"
        onDelete={onDelete}
      />

      <fieldset className="editor__set" disabled={readOnly || saving}>
        <Field
          label="Название теста"
          maxLength={200}
          value={values.title}
          onChange={setValue('title')}
          error={errors.title}
        />
        <div className="editor__row editor__row--three">
          <Field
            label="Время, мин"
            type="number"
            min="1"
            max="300"
            inputMode="numeric"
            value={values.timeLimitMin}
            onChange={setValue('timeLimitMin')}
            error={errors.timeLimitMin}
          />
          <Field
            label="Попыток"
            type="number"
            min="1"
            max="10"
            inputMode="numeric"
            value={values.maxAttempts}
            onChange={setValue('maxAttempts')}
            error={errors.maxAttempts}
          />
          <Field
            label={`Проходной балл, из ${questions.length}`}
            type="number"
            min="1"
            max={Math.max(questions.length, 1)}
            inputMode="numeric"
            value={values.passScore}
            onChange={setValue('passScore')}
            error={errors.passScore}
          />
        </div>
        <Check
          checked={values.showExplanations}
          onChange={(event) => {
            setValues((prev) => ({ ...prev, showExplanations: event.target.checked }))
            touch()
          }}
        >
          Показывать студенту разбор ошибок после завершения
        </Check>

        <div className="editor__questions">
          <SectionTitle right={<Eyebrow>{pluralize(questions.length, 'вопрос', 'вопроса', 'вопросов')}</Eyebrow>}>
            Вопросы
          </SectionTitle>
          {errors.questions && (
            <p className="editor__error" role="alert">
              {errors.questions}
            </p>
          )}

          {questions.map((q, index) => {
            const open = openId === q.id
            const error = problems[q.id] ?? (open && errors.questionProblems ? questionError(q) : '')
            const correctCount = q.options.filter((opt) => opt.correct).length
            return (
              <div key={q.id} className={open ? 'question question--open' : 'question'}>
                <div className="question__head">
                  <button
                    type="button"
                    className="question__toggle"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : q.id)}
                  >
                    <span className="question__num">{index + 1}.</span>
                    <span className="question__text">{q.text.trim() || 'Новый вопрос'}</span>
                  </button>
                  <span className="question__tools">
                    <button type="button" className="tbtn" onClick={() => setOpenId(open ? null : q.id)}>
                      {open ? 'Свернуть' : 'Изменить'}
                    </button>
                    {!readOnly && (
                      <ConfirmButton
                        ariaLabel={`Удалить вопрос ${index + 1}`}
                        onConfirm={() => removeQuestion(q.id)}
                      />
                    )}
                  </span>
                </div>
                {error && !open && (
                  <p className="question__error" role="alert">
                    {error}
                  </p>
                )}

                {open && (
                  <div className="question__body">
                    <Field
                      label="Текст вопроса"
                      value={q.text}
                      onChange={(event) => updateQuestion(q.id, { text: event.target.value })}
                    />
                    <Select
                      label="Тип ответа"
                      value={q.kind}
                      options={kindOptions}
                      onChange={(event) => changeKind(q, event.target.value)}
                    />
                    <div className="question__options" role="group" aria-label="Варианты ответа">
                      <div className="question__options-hint">
                        Отметьте {q.kind === 'single' ? 'верный вариант' : 'все верные варианты'} —{' '}
                        {correctCount ? `отмечено: ${correctCount}` : 'ничего не отмечено'}
                      </div>
                      {q.options.map((opt, optIndex) => (
                        <div key={opt.id} className="option-row">
                          <Check
                            type={q.kind === 'single' ? 'radio' : 'checkbox'}
                            name={`correct-${q.id}`}
                            checked={opt.correct}
                            aria-label={`Вариант ${optIndex + 1} верный`}
                            onChange={() => toggleCorrect(q, opt.id)}
                          />
                          <Field
                            aria-label={`Вариант ответа ${optIndex + 1}`}
                            placeholder={`Вариант ${optIndex + 1}`}
                            value={opt.text}
                            onChange={(event) =>
                              updateQuestion(q.id, {
                                options: q.options.map((o) =>
                                  o.id === opt.id ? { ...o, text: event.target.value } : o,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="tbtn option-row__remove"
                            aria-label={`Удалить вариант ${optIndex + 1}`}
                            disabled={q.options.length <= 2}
                            onClick={() =>
                              updateQuestion(q.id, { options: q.options.filter((o) => o.id !== opt.id) })
                            }
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      <Button
                        kind="ghost"
                        size="sm"
                        disabled={q.options.length >= 10}
                        onClick={() => updateQuestion(q.id, { options: [...q.options, newOption()] })}
                      >
                        + Вариант ответа
                      </Button>
                    </div>
                    <Field
                      multiline
                      rows={2}
                      label="Пояснение к ответу (необязательно)"
                      value={q.explain ?? ''}
                      onChange={(event) => updateQuestion(q.id, { explain: event.target.value })}
                    />
                    {error && (
                      <p className="editor__error" role="alert">
                        {error}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {!readOnly && (
            <div className="editor__add">
              <Button kind="secondary" onClick={addQuestion}>
                + Добавить вопрос
              </Button>
            </div>
          )}
        </div>
      </fieldset>

      {errors.form && (
        <p className="editor__error" role="alert">
          {errors.form}
        </p>
      )}

      {!readOnly && <SaveRow saved={saved} saving={saving} label="Сохранить тест" />}
    </form>
  )
}
