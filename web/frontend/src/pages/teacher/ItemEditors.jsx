import { useState } from 'react'
import AttachmentsEditor from '../../components/AttachmentsEditor'
import Button from '../../components/Button'
import Check from '../../components/Check'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { ANSWER_FORMATS, normalizeFormats } from '../../utils/answerFormats'
import { validateHomework, validateLesson } from '../../utils/teacher'

/** Общая шапка редактора: подпись типа, название и удаление элемента. */
export function EditorHead({ eyebrow, color, title, onDelete, readOnly, deleteLabel }) {
  return (
    <div className="editor__head">
      <div className="editor__head-text">
        <Eyebrow color={color}>{eyebrow}</Eyebrow>
        <div className="editor__title">{title || 'Без названия'}</div>
      </div>
      {!readOnly && <ConfirmButton label={deleteLabel} question="Удалить?" onConfirm={onDelete} />}
    </div>
  )
}

/** Строка кнопок сохранения с подтверждением «Сохранено». */
export function SaveRow({ saved, saving = false, label = 'Сохранить' }) {
  return (
    <div className="editor__actions">
      <Button kind="dark" type="submit" disabled={saving}>
        {saving ? 'Сохраняем…' : label}
      </Button>
      {saved && (
        <span className="editor__saved" role="status">
          Сохранено
        </span>
      )}
    </div>
  )
}

export function LessonEditor({ item, readOnly, onSave, onDelete }) {
  const [values, setValues] = useState({
    title: item.title ?? '',
    minutes: String(item.minutes ?? 15),
    content: item.content ?? '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validateLesson(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setSaving(true)
    try {
      await onSave({ title: values.title.trim(), minutes: Number(values.minutes), content: values.content })
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        minutes: fields.minutes ?? '',
        form: !fields.title && !fields.minutes ? err?.message ?? 'Не удалось сохранить урок' : '',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <EditorHead
        eyebrow="Редактор урока"
        title={item.title}
        readOnly={readOnly}
        deleteLabel="Удалить урок"
        onDelete={onDelete}
      />
      <fieldset className="editor__set" disabled={readOnly || saving}>
        <div className="editor__row">
          <Field label="Название урока" value={values.title} onChange={setValue('title')} error={errors.title} />
          <Field
            className="editor__narrow"
            label="Длительность, мин"
            type="number"
            min="1"
            inputMode="numeric"
            value={values.minutes}
            onChange={setValue('minutes')}
            error={errors.minutes}
          />
        </div>
        <Field
          multiline
          rows={6}
          label="Материал урока"
          value={values.content}
          onChange={setValue('content')}
          hint="Текст урока и примеры кода (блоки ```...```)."
        />
      </fieldset>
      {errors.form && (
        <p className="editor__error" role="alert">
          {errors.form}
        </p>
      )}
      {!readOnly && <SaveRow saved={saved} saving={saving} />}
    </form>
  )
}

export function HomeworkEditor({ item, readOnly, onSave, onDelete }) {
  const [values, setValues] = useState({
    title: item.title ?? '',
    description: item.description ?? '',
    due: item.due ?? '',
    max: String(item.max ?? 10),
    answerFormats: normalizeFormats(item.answerFormats),
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setSaved(false)
  }

  const toggleFormat = (format) => (event) => {
    const checked = event.target.checked
    setValues((prev) => {
      const set = new Set(prev.answerFormats)
      if (checked) set.add(format)
      else set.delete(format)
      return { ...prev, answerFormats: ANSWER_FORMATS.map((f) => f.value).filter((v) => set.has(v)) }
    })
    setErrors((prev) => ({ ...prev, answerFormats: '', form: '' }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validateHomework(values)
    if (values.answerFormats.length === 0) nextErrors.answerFormats = 'Выберите хотя бы один формат ответа'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setSaving(true)
    try {
      await onSave({
        title: values.title.trim(),
        description: values.description.trim(),
        due: values.due,
        max: Number(values.max),
        answerFormats: values.answerFormats,
      })
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        description: fields.description ?? '',
        due: fields.due ?? '',
        max: fields.max ?? fields.maxScore ?? '',
        answerFormats: fields.answerFormats ?? '',
        form:
          !fields.title && !fields.description && !fields.due && !fields.max && !fields.maxScore && !fields.answerFormats
            ? err?.message ?? 'Не удалось сохранить задание'
            : '',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <EditorHead
          eyebrow="Редактор домашнего задания"
          color="var(--flame-text)"
          title={item.title}
          readOnly={readOnly}
          deleteLabel="Удалить задание"
          onDelete={onDelete}
        />
        <fieldset className="editor__set" disabled={readOnly || saving}>
          <Field label="Название" value={values.title} onChange={setValue('title')} error={errors.title} />
          <Field
            multiline
            rows={6}
            label="Условие задания"
            value={values.description}
            onChange={setValue('description')}
            error={errors.description}
          />
          <div className="editor__row">
            <Field label="Дедлайн" type="date" value={values.due} onChange={setValue('due')} error={errors.due} />
            <Field
              className="editor__narrow"
              label="Максимальный балл"
              type="number"
              min="1"
              inputMode="numeric"
              value={values.max}
              onChange={setValue('max')}
              error={errors.max}
            />
          </div>
          <fieldset className="editor__formats" aria-describedby="answer-formats-hint">
            <legend className="field__label">Формат ответа студента</legend>
            <div className="editor__formats-list">
              {ANSWER_FORMATS.map((format) => (
                <Check
                  key={format.value}
                  checked={values.answerFormats.includes(format.value)}
                  onChange={toggleFormat(format.value)}
                >
                  <span className="editor__format">
                    <span>{format.label}</span>
                    <span className="editor__format-ext">
                      {format.extensions.length > 0
                        ? format.extensions.map((e) => `.${e}`).join(', ')
                        : 'без файла, ответ вводится в поле'}
                    </span>
                  </span>
                </Check>
              ))}
            </div>
            {errors.answerFormats ? (
              <span className="field__error" role="alert">
                {errors.answerFormats}
              </span>
            ) : (
              <span className="field__hint" id="answer-formats-hint">
                Студент сможет прислать ответ только в выбранных видах. Нужен хотя бы один.
              </span>
            )}
          </fieldset>
        </fieldset>
        {errors.form && (
          <p className="editor__error" role="alert">
            {errors.form}
          </p>
        )}
        {!readOnly && <SaveRow saved={saved} saving={saving} />}
      </form>
      <AttachmentsEditor homeworkId={item.id} readOnly={readOnly} />
    </>
  )
}
