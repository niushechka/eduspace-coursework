import { useState } from 'react'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Select from '../../components/Select'
import { validateCourseInfo } from '../../utils/teacher'
import './CourseInfoForm.css'

/** Форма «название — категория — описание» для создания и редактирования курса. */
export default function CourseInfoForm({ initial, categories = [], submitLabel, onSubmit, onCancel, readOnly = false }) {
  const defaultCategoryId =
    initial.categoryId ??
    categories.find((c) => c.name === initial.category)?.id ??
    categories[0]?.id ??
    ''

  const [values, setValues] = useState({
    title: initial.title ?? '',
    categoryId: defaultCategoryId ? String(defaultCategoryId) : '',
    category: initial.category ?? '',
    description: initial.description ?? '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const effectiveCategoryId = values.categoryId || (categories[0]?.id ? String(categories[0].id) : '')
  const effectiveCategoryName =
    categories.find((c) => String(c.id) === String(effectiveCategoryId))?.name ?? values.category

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const payload = {
      title: values.title.trim(),
      categoryId: effectiveCategoryId ? Number(effectiveCategoryId) : undefined,
      category: effectiveCategoryName,
      description: values.description.trim(),
    }
    const nextErrors = validateCourseInfo(payload)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      setSaved(false)
      return
    }
    setSaving(true)
    try {
      await onSubmit(payload)
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        category: fields.category ?? '',
        description: fields.description ?? '',
        form: !fields.title && !fields.category && !fields.description ? err?.message ?? 'Не удалось сохранить курс' : '',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  const options =
    categories.length > 0
      ? categories.map((c) => ({ value: String(c.id), label: c.name }))
      : values.category
        ? [{ value: String(effectiveCategoryId || values.category), label: values.category }]
        : [{ value: '', label: 'Загрузка категорий…' }]

  return (
    <form className="info-form" onSubmit={handleSubmit} noValidate>
      <fieldset className="info-form__set" disabled={readOnly || saving}>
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
          name="categoryId"
          value={effectiveCategoryId}
          onChange={setValue('categoryId')}
          options={options}
        />
        {errors.category && (
          <p className="editor__error" role="alert">
            {errors.category}
          </p>
        )}
        <Field
          multiline
          rows={5}
          label="Описание"
          name="description"
          maxLength={5000}
          value={values.description}
          onChange={setValue('description')}
          error={errors.description}
          hint="Что студент узнает и чему научится — это видно в каталоге."
        />
      </fieldset>
      {errors.form && (
        <p className="editor__error" role="alert">
          {errors.form}
        </p>
      )}
      {!readOnly && (
        <div className="info-form__actions">
          <Button kind="dark" type="submit" disabled={saving}>
            {saving ? 'Сохраняем…' : submitLabel}
          </Button>
          {onCancel && (
            <Button kind="secondary" onClick={onCancel} disabled={saving}>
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
