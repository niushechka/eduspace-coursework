import { useState } from 'react'
import AdminLayout from '../../components/AdminLayout'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import ConfirmDialog from '../../components/ConfirmDialog'
import AdminFlash from '../../components/admin/AdminFlash'
import { useAdminData } from '../../context/useAdminData'
import { pluralize } from '../../utils/format'
import './CategoriesPage.css'

const NEW = 'new'

/** Форма категории: key = id категории, поэтому при выборе другой строки состояние сбрасывается. */
function CategoryForm({ category, categories, coursesCount = 0, deleting = false, onSave, onCancel, onDelete }) {
  const isNew = !category
  const [name, setName] = useState(category?.name ?? '')
  const [description, setDescription] = useState(category?.description ?? '')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  const others = categories.filter((item) => item.id !== category?.id)
  const locked = saving || deleting

  const handleName = (event) => {
    setName(event.target.value)
    if (errors.name || errors.form) setErrors((prev) => ({ ...prev, name: '', form: '' }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (locked) return
    const trimmed = name.trim().replace(/\s+/g, ' ')
    const nextErrors = {
      name: !trimmed
        ? 'Введите название категории'
        : trimmed.length < 2 || trimmed.length > 100
          ? 'Название — от 2 до 100 символов'
          : others.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())
            ? 'Категория с таким названием уже есть'
            : '',
      description: description.length > 1000 ? 'Не больше 1000 символов' : '',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    setSaving(true)
    try {
      await onSave({ name: trimmed, description: description.trim() })
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        name: fields.name ?? '',
        description: fields.description ?? '',
        form: !fields.name && !fields.description ? err?.message ?? 'Не удалось сохранить категорию' : '',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <form className="admin-form" onSubmit={handleSubmit} noValidate>
        <Field
          label="Название"
          value={name}
          maxLength={100}
          placeholder="Например, «Финансы»"
          error={errors.name}
          onChange={handleName}
        />
        <Field
          label="Описание"
          multiline
          rows={4}
          value={description}
          maxLength={1000}
          placeholder="Пара предложений для страницы категории"
          hint={`${description.length} из 1000`}
          error={errors.description}
          onChange={(event) => {
            setDescription(event.target.value)
            if (errors.description || errors.form) setErrors((prev) => ({ ...prev, description: '', form: '' }))
          }}
        />
        {errors.form && (
          <p className="admin-flash admin-flash--error" role="alert">
            {errors.form}
          </p>
        )}
        <div className="admin-form__actions">
          <Button kind="dark" type="submit" disabled={locked}>
            {saving ? 'Сохраняем…' : isNew ? 'Создать' : 'Сохранить'}
          </Button>
          <Button kind="secondary" onClick={onCancel} disabled={locked}>
            Отмена
          </Button>
          {!isNew &&
            (coursesCount > 0 ? (
              <Button
                kind="danger"
                type="button"
                aria-label={`Удалить категорию «${category.name}» (недоступно: есть курсы)`}
                disabled={locked}
                onClick={onDelete}
              >
                Удалить
              </Button>
            ) : (
              <Button
                kind="danger"
                type="button"
                disabled={locked}
                aria-label={`Удалить категорию «${category.name}»`}
                onClick={() => setDeleteConfirmOpen(true)}
              >
                Удалить
              </Button>
            ))}
        </div>
      </form>

      {deleteConfirmOpen && (
        <ConfirmDialog
          title="Удалить категорию?"
          message={`Удалить категорию «${category.name}»? Это действие нельзя отменить.`}
          cancelLabel="Отмена"
          confirmLabel="Удалить"
          confirmKind="danger"
          busy={deleting}
          busyLabel="Удаляем…"
          onCancel={() => {
            if (!deleting) setDeleteConfirmOpen(false)
          }}
          onConfirm={() => {
            setDeleteConfirmOpen(false)
            onDelete()
          }}
        />
      )}
    </Card>
  )
}

export default function CategoriesPage() {
  const {
    categories,
    courses,
    loading,
    error,
    reloadCategories,
    addCategory,
    updateCategory,
    deleteCategory,
  } = useAdminData()
  const [selectedId, setSelectedId] = useState(NEW)
  const [flash, setFlash] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [formKey, setFormKey] = useState(0)

  const countOf = (item) => item.coursesCount ?? courses.filter((c) => c.categoryId === item.id).length
  const selected = categories.find((item) => item.id === selectedId) ?? null

  const say = (text, isError = false) => setFlash({ text, error: isError })

  const handleSave = async (values) => {
    if (selected) {
      await updateCategory(selected.id, values)
      say(`Категория «${values.name}» сохранена.`)
    } else {
      const created = await addCategory(values)
      setSelectedId(created.id)
      say(`Категория «${created.name}» создана.`)
    }
    setFormKey((value) => value + 1)
  }

  const startNew = () => {
    setSelectedId(NEW)
    setFormKey((value) => value + 1)
    setFlash(null)
  }

  const selectCategory = (id) => {
    setSelectedId(id)
    setFormKey((value) => value + 1)
    setFlash(null)
  }

  const handleDelete = async (category) => {
    const count = countOf(category)
    if (count > 0) {
      say(
        `Нельзя удалить «${category.name}»: в категории ${pluralize(count, 'курс', 'курса', 'курсов')}. Сначала перенесите курсы в другую категорию.`,
        true,
      )
      return
    }
    if (busyId) return
    setBusyId(category.id)
    try {
      await deleteCategory(category.id)
      if (selectedId === category.id) startNew()
      say(`Категория «${category.name}» удалена.`)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось удалить категорию', true)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Категории курсов"
        right={
          <Button kind="dark" onClick={startNew}>
            + Новая категория
          </Button>
        }
      />

      <AdminFlash flash={flash} />

      <div className="admin-grid admin-grid--wide">
        <div>
          <SectionTitle right={<Eyebrow>{categories.length} шт.</Eyebrow>}>Категории</SectionTitle>
          {error && categories.length === 0 ? (
            <Card className="admin-empty" role="alert">
              Не удалось загрузить категории: {error}{' '}
              <Button kind="secondary" size="sm" onClick={reloadCategories}>
                Повторить
              </Button>
            </Card>
          ) : loading && categories.length === 0 ? (
            <Card className="admin-empty" role="status">
              Загружаем категории…
            </Card>
          ) : categories.length === 0 ? (
            <Card className="admin-empty">Категорий пока нет — создайте первую.</Card>
          ) : (
            <Card pad={0}>
              <div className="alist__head cats__cols" aria-hidden="true">
                <span>Название</span>
                <span>Курсов</span>
              </div>
              <ul className="alist" aria-label="Категории курсов">
                {categories.map((item) => {
                  const count = countOf(item)
                  const isSelected = item.id === selectedId
                  return (
                    <li key={item.id} className="alist__item">
                      <div
                        className={
                          isSelected
                            ? 'alist__row cats__cols cats__row alist__row--selected'
                            : 'alist__row cats__cols cats__row'
                        }
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        aria-label={`Редактировать категорию «${item.name}»`}
                        onClick={() => selectCategory(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            selectCategory(item.id)
                          }
                        }}
                      >
                        <div className="alist__cell">
                          <div className="alist__name">{item.name}</div>
                          {item.description && <div className="alist__sub cats__desc">{item.description}</div>}
                        </div>
                        <div className="alist__cell">
                          <span className="alist__label">Курсов: </span>
                          {count}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </div>

        <div className="admin-side">
          <SectionTitle>{selected ? 'Редактирование' : 'Новая категория'}</SectionTitle>
          <CategoryForm
            key={`${selectedId}-${formKey}`}
            category={selected}
            categories={categories}
            coursesCount={selected ? countOf(selected) : 0}
            deleting={selected ? busyId === selected.id : false}
            onSave={handleSave}
            onCancel={startNew}
            onDelete={selected ? () => handleDelete(selected) : undefined}
          />
        </div>
      </div>
    </AdminLayout>
  )
}
