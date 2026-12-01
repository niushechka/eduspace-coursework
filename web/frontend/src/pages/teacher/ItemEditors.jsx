import { useState } from 'react'
import Button from '../../components/Button'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import ConfirmButton from '../../components/teacher/ConfirmButton'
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
export function SaveRow({ saved, label = 'Сохранить' }) {
  return (
    <div className="editor__actions">
      <Button kind="dark" type="submit">
        {label}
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
    title: item.title,
    minutes: String(item.minutes),
    content: item.content ?? '',
  })
  const [errors, setErrors] = useState({})
  const [saved, setSaved] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '' }))
    setSaved(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const nextErrors = validateLesson(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    onSave({ title: values.title.trim(), minutes: Number(values.minutes), content: values.content })
    setSaved(true)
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
      <fieldset className="editor__set" disabled={readOnly}>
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
          hint="Текст урока. Видео и файлы подключатся после интеграции с хранилищем."
        />
      </fieldset>
      {!readOnly && <SaveRow saved={saved} />}
    </form>
  )
}

export function HomeworkEditor({ item, readOnly, onSave, onDelete }) {
  const [values, setValues] = useState({
    title: item.title,
    description: item.description,
    due: item.due,
    max: String(item.max),
  })
  const [errors, setErrors] = useState({})
  const [saved, setSaved] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '' }))
    setSaved(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const nextErrors = validateHomework(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    onSave({
      title: values.title.trim(),
      description: values.description.trim(),
      due: values.due,
      max: Number(values.max),
    })
    setSaved(true)
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <EditorHead
        eyebrow="Редактор домашнего задания"
        color="var(--flame-text)"
        title={item.title}
        readOnly={readOnly}
        deleteLabel="Удалить задание"
        onDelete={onDelete}
      />
      <fieldset className="editor__set" disabled={readOnly}>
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
      </fieldset>
      {!readOnly && <SaveRow saved={saved} />}
    </form>
  )
}
