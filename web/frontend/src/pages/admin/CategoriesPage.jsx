import { useState } from 'react'
import AdminLayout from '../../components/AdminLayout'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import ConfirmAction from '../../components/admin/ConfirmAction'
import { useAdminData } from '../../context/useAdminData'
import { slugify } from '../../utils/admin'
import { pluralize } from '../../utils/format'
import './CategoriesPage.css'

const NEW = 'new'

/** Форма категории: key = id категории, поэтому при выборе другой строки состояние сбрасывается. */
function CategoryForm({ category, categories, onSave, onCancel }) {
  const isNew = !category
  const [name, setName] = useState(category?.name ?? '')
  const [slug, setSlug] = useState(category?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(!isNew)
  const [description, setDescription] = useState(category?.description ?? '')
  const [errors, setErrors] = useState({})

  const others = categories.filter((item) => item.id !== category?.id)

  const handleName = (event) => {
    const value = event.target.value
    setName(value)
    if (!slugTouched) setSlug(slugify(value))
    if (errors.name) setErrors((prev) => ({ ...prev, name: '' }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const trimmed = name.trim().replace(/\s+/g, ' ')
    const nextErrors = {
      name: !trimmed
        ? 'Введите название категории'
        : trimmed.length < 2 || trimmed.length > 40
          ? 'Название — от 2 до 40 символов'
          : others.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())
            ? 'Категория с таким названием уже есть'
            : '',
      slug: !slug
        ? 'Введите адрес категории'
        : !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
          ? 'Только строчная латиница, цифры и дефисы'
          : others.some((item) => item.slug === slug)
            ? 'Такой адрес уже занят'
            : '',
      description: description.length > 200 ? 'Не больше 200 символов' : '',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    onSave({ name: trimmed, slug, description: description.trim() })
  }

  return (
    <Card>
      <form className="admin-form" onSubmit={handleSubmit} noValidate>
        <Field
          label="Название"
          value={name}
          maxLength={60}
          placeholder="Например, «Финансы»"
          error={errors.name}
          onChange={handleName}
        />
        <Field
          label="Адрес в каталоге"
          value={slug}
          placeholder="finance"
          hint="Латиница и дефисы"
          error={errors.slug}
          onChange={(event) => {
            setSlug(event.target.value.toLowerCase())
            setSlugTouched(true)
            if (errors.slug) setErrors((prev) => ({ ...prev, slug: '' }))
          }}
        />
        <Field
          label="Описание"
          multiline
          rows={4}
          value={description}
          placeholder="Пара предложений для страницы категории"
          hint={`${description.length} из 200`}
          error={errors.description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <div className="admin-form__actions">
          <Button kind="dark" type="submit">
            {isNew ? 'Создать' : 'Сохранить'}
          </Button>
          <Button kind="secondary" onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default function CategoriesPage() {
  const { categories, courses, addCategory, updateCategory, deleteCategory } = useAdminData()
  const [selectedId, setSelectedId] = useState(NEW)
  const [flash, setFlash] = useState(null)
  // счётчик нужен, чтобы после сохранения пересоздать форму с чистым состоянием
  const [formKey, setFormKey] = useState(0)

  const countOf = (id) => courses.filter((item) => item.categoryId === id).length
  const selected = categories.find((item) => item.id === selectedId) ?? null
  const emptyOnes = categories.filter((item) => countOf(item.id) === 0)

  const say = (text, error = false) => setFlash({ text, error })

  const handleSave = (values) => {
    if (selected) {
      // TODO: PATCH /admin/categories/:id
      updateCategory(selected.id, values)
      say(`Категория «${values.name}» сохранена.`)
    } else {
      // TODO: POST /admin/categories
      const id = `cat-${values.slug}`
      addCategory({ id, ...values })
      setSelectedId(id)
      say(`Категория «${values.name}» создана.`)
    }
    setFormKey((value) => value + 1)
  }

  const startNew = () => {
    setSelectedId(NEW)
    setFormKey((value) => value + 1)
    setFlash(null)
  }

  const handleDelete = (category) => {
    const count = countOf(category.id)
    if (count > 0) {
      say(
        `Нельзя удалить «${category.name}»: в категории ${pluralize(count, 'курс', 'курса', 'курсов')}. Сначала перенесите курсы в другую категорию.`,
        true,
      )
      return
    }
    deleteCategory(category.id)
    if (selectedId === category.id) startNew()
    say(`Категория «${category.name}» удалена.`)
  }

  const note = emptyOnes.length
    ? `Категорию с курсами удалить нельзя — сначала перенесите курсы в другую. Сейчас удалить можно только: ${emptyOnes.map((item) => `«${item.name}»`).join(', ')}.`
    : 'Категорию с курсами удалить нельзя — сначала перенесите курсы в другую. Сейчас пустых категорий нет.'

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

      {flash && (
        <p className={flash.error ? 'admin-flash admin-flash--error' : 'admin-flash'} role={flash.error ? 'alert' : 'status'}>
          {flash.text}
        </p>
      )}

      <div className="admin-grid admin-grid--wide">
        <div>
          <SectionTitle right={<Eyebrow>{categories.length} шт.</Eyebrow>}>Категории</SectionTitle>
          {categories.length === 0 ? (
            <Card className="admin-empty">Категорий пока нет — создайте первую.</Card>
          ) : (
            <Card pad={0}>
              <div className="alist__head cats__cols" aria-hidden="true">
                <span>Название</span>
                <span>Адрес</span>
                <span>Курсов</span>
                <span />
              </div>
              <ul className="alist" aria-label="Категории курсов">
                {categories.map((item) => {
                  const count = countOf(item.id)
                  return (
                    <li key={item.id} className="alist__item">
                      <div className={item.id === selectedId ? 'alist__row cats__cols alist__row--selected' : 'alist__row cats__cols'}>
                        <div className="alist__cell">
                          <div className="alist__name">{item.name}</div>
                          {item.description && <div className="alist__sub cats__desc">{item.description}</div>}
                        </div>
                        <div className="alist__cell cats__slug">
                          <span className="alist__label">Адрес: </span>/catalog/{item.slug}
                        </div>
                        <div className="alist__cell">
                          <span className="alist__label">Курсов: </span>
                          {count}
                        </div>
                        <div className="alist__actions">
                          <Button
                            kind="ghost"
                            size="sm"
                            aria-label={`Изменить категорию «${item.name}»`}
                            onClick={() => {
                              setSelectedId(item.id)
                              setFormKey((value) => value + 1)
                            }}
                          >
                            Изменить
                          </Button>
                          {count > 0 ? (
                            <Button
                              kind="danger"
                              size="sm"
                              aria-label={`Удалить категорию «${item.name}» (недоступно: есть курсы)`}
                              onClick={() => handleDelete(item)}
                            >
                              Удалить
                            </Button>
                          ) : (
                            <ConfirmAction
                              label="Удалить"
                              question="Удалить?"
                              ariaLabel={`Удалить категорию «${item.name}»`}
                              onConfirm={() => handleDelete(item)}
                            />
                          )}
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
            onSave={handleSave}
            onCancel={startNew}
          />
          <p className="admin-note">{note}</p>
        </div>
      </div>
    </AdminLayout>
  )
}
