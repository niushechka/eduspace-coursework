import { useState } from 'react'
import Button from '../../components/Button'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { useTeacherData } from '../../context/useTeacherData'
import { typeLabels } from '../../utils/teacher'

const typeTone = { lesson: 'var(--muted)', test: 'var(--truffle)', homework: 'var(--flame-text)' }

/** Дерево курса: модули и элементы с добавлением, переименованием, удалением и порядком. */
export default function StructurePanel({ course, selectedId, onSelect, readOnly }) {
  const { addModule, renameModule, deleteModule, moveModule, addItem, deleteItem, moveItem } = useTeacherData()
  const [renaming, setRenaming] = useState(null) // { id, title }

  const startRename = (module) => setRenaming({ id: module.id, title: module.title })

  const commitRename = () => {
    if (!renaming) return
    const title = renaming.title.trim()
    if (!title) return
    renameModule(course.id, renaming.id, title)
    setRenaming(null)
  }

  const handleAddModule = () => {
    const id = addModule(course.id)
    setRenaming({ id, title: 'Новый модуль' })
  }

  const handleAddItem = (moduleId, type) => onSelect(addItem(course.id, moduleId, type))

  return (
    <div className="structure">
      {course.modules.length === 0 && (
        <p className="structure__empty">В курсе пока нет модулей. Добавьте первый, чтобы собрать программу.</p>
      )}

      {course.modules.map((module, moduleIndex) => {
        const editing = renaming?.id === module.id
        return (
          <section key={module.id} className="module" aria-label={module.title}>
            <div className="module__head">
              {editing ? (
                <form
                  className="module__rename"
                  onSubmit={(event) => {
                    event.preventDefault()
                    commitRename()
                  }}
                >
                  <input
                    className="field__input module__input"
                    aria-label="Название модуля"
                    value={renaming.title}
                    onChange={(event) => setRenaming({ id: module.id, title: event.target.value })}
                    autoFocus
                    onFocus={(event) => event.target.select()}
                  />
                  <Button kind="dark" size="sm" type="submit" disabled={!renaming.title.trim()}>
                    Готово
                  </Button>
                  <Button kind="ghost" size="sm" onClick={() => setRenaming(null)}>
                    Отмена
                  </Button>
                </form>
              ) : (
                <>
                  <h3 className="module__title">{module.title}</h3>
                  {!readOnly && (
                    <span className="module__tools">
                      <button
                        type="button"
                        className="tbtn tbtn--arrow"
                        aria-label={`Поднять модуль «${module.title}»`}
                        disabled={moduleIndex === 0}
                        onClick={() => moveModule(course.id, module.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="tbtn tbtn--arrow"
                        aria-label={`Опустить модуль «${module.title}»`}
                        disabled={moduleIndex === course.modules.length - 1}
                        onClick={() => moveModule(course.id, module.id, 1)}
                      >
                        ↓
                      </button>
                      <button type="button" className="tbtn" onClick={() => startRename(module)}>
                        Изменить
                      </button>
                      <ConfirmButton
                        ariaLabel={`Удалить модуль «${module.title}»`}
                        question={module.items.length ? `Удалить с ${module.items.length} эл.?` : 'Удалить?'}
                        onConfirm={() => deleteModule(course.id, module.id)}
                      />
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="module__box">
              {module.items.length === 0 && <div className="module__empty">В модуле пока пусто</div>}
              {module.items.map((item, index) => {
                const selected = item.id === selectedId
                return (
                  <div key={item.id} className={selected ? 'srow srow--selected' : 'srow'}>
                    <span className="srow__type" style={{ color: typeTone[item.type] }}>
                      {typeLabels[item.type]}
                    </span>
                    <button
                      type="button"
                      className="srow__title"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => onSelect(item.id)}
                    >
                      {item.title || 'Без названия'}
                    </button>
                    <span className="srow__tools">
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            className="tbtn tbtn--arrow"
                            aria-label={`Поднять «${item.title}»`}
                            disabled={index === 0}
                            onClick={() => moveItem(course.id, item.id, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="tbtn tbtn--arrow"
                            aria-label={`Опустить «${item.title}»`}
                            disabled={index === module.items.length - 1}
                            onClick={() => moveItem(course.id, item.id, 1)}
                          >
                            ↓
                          </button>
                        </>
                      )}
                      <button type="button" className="tbtn" onClick={() => onSelect(item.id)}>
                        {readOnly ? 'Открыть' : 'Изменить'}
                      </button>
                      {!readOnly && (
                        <ConfirmButton
                          ariaLabel={`Удалить «${item.title}»`}
                          onConfirm={() => deleteItem(course.id, item.id)}
                        />
                      )}
                    </span>
                  </div>
                )
              })}
            </div>

            {!readOnly && (
              <div className="module__add">
                <Button kind="ghost" size="sm" onClick={() => handleAddItem(module.id, 'lesson')}>
                  + Урок
                </Button>
                <Button kind="ghost" size="sm" onClick={() => handleAddItem(module.id, 'test')}>
                  + Тест
                </Button>
                <Button kind="ghost" size="sm" onClick={() => handleAddItem(module.id, 'homework')}>
                  + Домашнее задание
                </Button>
              </div>
            )}
          </section>
        )
      })}

      {!readOnly && (
        <Button kind="secondary" onClick={handleAddModule}>
          + Добавить модуль
        </Button>
      )}
    </div>
  )
}
