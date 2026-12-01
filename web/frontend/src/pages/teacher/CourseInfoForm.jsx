import { useState } from 'react'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Select from '../../components/Select'
import { courseCategories } from '../../data/teacherData'
import { validateCourseInfo } from '../../utils/teacher'
import './CourseInfoForm.css'

/** Форма «название · категория · описание» для создания и редактирования курса. */
export default function CourseInfoForm({ initial, submitLabel, onSubmit, onCancel, readOnly = false }) {
  const [values, setValues] = useState({
    title: initial.title,
    category: initial.category,
    description: initial.description,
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
    const nextErrors = validateCourseInfo(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      setSaved(false)
      return
    }
    onSubmit(values)
    setSaved(true)
  }

  return (
    <form className="info-form" onSubmit={handleSubmit} noValidate>
      <fieldset className="info-form__set" disabled={readOnly}>
        <Field
          label="Название курса"
          name="title"
          maxLength={120}
          value={values.title}
          onChange={setValue('title')}
          error={errors.title}
          placeholder="Например, «Основы UI-дизайна»"
        />
        <Select
          label="Категория"
          name="category"
          value={values.category}
          onChange={setValue('category')}
          options={courseCategories.map((name) => ({ value: name, label: name }))}
        />
        <Field
          multiline
          rows={5}
          label="Описание"
          name="description"
          value={values.description}
          onChange={setValue('description')}
          error={errors.description}
          hint="Что студент узнает и чему научится — это видно в каталоге."
        />
      </fieldset>
      {!readOnly && (
        <div className="info-form__actions">
          <Button kind="dark" type="submit">
            {submitLabel}
          </Button>
          {onCancel && (
            <Button kind="secondary" onClick={onCancel}>
              Отмена
            </Button>
          )}
          {saved && (
            <span className="info-form__saved" role="status">
              Сохранено
            </span>
          )}
        </div>
      )}
    </form>
  )
}
