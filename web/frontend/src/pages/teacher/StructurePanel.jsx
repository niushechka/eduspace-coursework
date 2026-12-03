import { useMemo, useRef, useState } from 'react'
import Button from '../../components/Button'
import DragHandle from '../../components/icons/DragHandle'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { useTeacherData } from '../../context/useTeacherData'
import { useAttachmentCounts } from '../../hooks/useAttachments'
import { DEFAULT_ANSWER_FORMATS } from '../../utils/answerFormats'
import { pluralize } from '../../utils/format'
import { courseItems, typeLabels } from '../../utils/teacher'

const typeTone = { lesson: 'var(--muted)', test: 'var(--truffle)', homework: 'var(--flame-text)' }
const itemKeyOf = (item) => item?.key ?? `${item.type}:${item.id}`

const DND_MODULE = 'application/x-eduspace-module'
const DND_ITEM = 'application/x-eduspace-item'

function dropIndexFromPoint(clientY, element, baseIndex) {
  const rect = element.getBoundingClientRect()
  return clientY < rect.top + rect.height / 2 ? baseIndex : baseIndex + 1
}

function toIndexAfterRemove(fromIndex, insertIndex) {
  if (insertIndex > fromIndex) return insertIndex - 1
  return insertIndex
}

/** Дерево курса: модули и элементы с добавлением, переименованием, удалением и порядком (через API). */
export default function StructurePanel({ course, selectedKey, onSelect, onError, readOnly }) {
  const { addModule, renameModule, deleteModule, moveModule, addItem, deleteItem, moveItem } = useTeacherData()
  const [renaming, setRenaming] = useState(null) // { id, title }
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(null) // { kind, id, moduleId?, type?, fromIndex }
  const [over, setOver] = useState(null) // { kind, moduleId?, insertIndex }
  const dragRef = useRef(null)
  const overRef = useRef(null)

  const homeworkIds = useMemo(
    () =>
      courseItems(course)
        .filter((i) => i.type === 'homework')
        .map((i) => i.id),
    [course],
  )
  const attachCounts = useAttachmentCounts(homeworkIds)

  const runAction = async (fn) => {
    if (busy) return
    onError?.('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Не удалось выполнить операцию')
    } finally {
      setBusy(false)
    }
  }

  const setDragState = (next) => {
    dragRef.current = next
    setDrag(next)
  }

  const setOverState = (next) => {
    const value = typeof next === 'function' ? next(overRef.current) : next
    overRef.current = value
    setOver(value)
  }

  const clearDnD = () => {
    dragRef.current = null
    overRef.current = null
    setDrag(null)
    setOver(null)
  }

  const startRename = (module) => setRenaming({ id: module.id, title: module.title })

  const commitRename = () => {
    if (!renaming) return
    const title = renaming.title.trim().replace(/\s+/g, ' ')
    if (!title || title.length > 200) return
    const targetId = renaming.id
    void runAction(async () => {
      await renameModule(course.id, targetId, title)
      setRenaming(null)
    })
  }

  const handleAddModule = () =>
    runAction(async () => {
      const mod = await addModule(course.id, 'Новый модуль')
      setRenaming({ id: mod.id, title: mod.title })
    })

  const handleAddItem = (moduleId, type) =>
    runAction(async () => {
      const defaults = {
        lesson: { title: 'Новый урок', minutes: 15, content: '' },
        test: { title: 'Новый тест', timeLimitMin: 20, maxAttempts: 3, passScore: 1, showExplanations: true },
        homework: { title: 'Новое домашнее задание', description: '', max: 10, answerFormats: DEFAULT_ANSWER_FORMATS },
      }
      const created = await addItem(course.id, moduleId, type, defaults[type])
      onSelect(itemKeyOf(created))
    })

  const beginModuleDrag = (event, module, fromIndex) => {
    if (readOnly || busy) return
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DND_MODULE, String(module.id))
    event.dataTransfer.setData('text/plain', module.title)
    setDragState({ kind: 'module', id: module.id, fromIndex })
    setOverState(null)
  }

  const beginItemDrag = (event, moduleId, item, fromIndex) => {
    if (readOnly || busy) return
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DND_ITEM, JSON.stringify({ moduleId, type: item.type, id: item.id }))
    event.dataTransfer.setData('text/plain', item.title || 'Без названия')
    setDragState({ kind: 'item', id: item.id, moduleId, type: item.type, fromIndex })
    setOverState(null)
  }

  const onModuleDragOver = (event, moduleIndex) => {
    if (!dragRef.current || dragRef.current.kind !== 'module') return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const insertIndex = dropIndexFromPoint(event.clientY, event.currentTarget, moduleIndex)
    setOverState((prev) =>
      prev?.kind === 'module' && prev.insertIndex === insertIndex ? prev : { kind: 'module', insertIndex },
    )
  }

  const onItemDragOver = (event, moduleId, itemIndex) => {
    const current = dragRef.current
    if (!current || current.kind !== 'item' || current.moduleId !== moduleId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const insertIndex = dropIndexFromPoint(event.clientY, event.currentTarget, itemIndex)
    setOverState((prev) =>
      prev?.kind === 'item' && prev.moduleId === moduleId && prev.insertIndex === insertIndex
        ? prev
        : { kind: 'item', moduleId, insertIndex },
    )
  }

  const onModuleBoxDragOver = (event, moduleId, itemCount) => {
    const current = dragRef.current
    if (!current || current.kind !== 'item' || current.moduleId !== moduleId || itemCount > 0) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setOverState({ kind: 'item', moduleId, insertIndex: 0 })
  }

  const commitModuleDrop = () => {
    const current = dragRef.current
    const target = overRef.current
    if (!current || current.kind !== 'module' || !target || target.kind !== 'module') {
      clearDnD()
      return
    }
    const nextIndex = toIndexAfterRemove(current.fromIndex, target.insertIndex)
    const moduleId = current.id
    clearDnD()
    if (nextIndex === current.fromIndex) return
    void runAction(() => moveModule(course.id, moduleId, { toIndex: nextIndex }))
  }

  const commitItemDrop = () => {
    const current = dragRef.current
    const target = overRef.current
    if (!current || current.kind !== 'item' || !target || target.kind !== 'item' || target.moduleId !== current.moduleId) {
      clearDnD()
      return
    }
    const nextIndex = toIndexAfterRemove(current.fromIndex, target.insertIndex)
    const { type, id } = current
    clearDnD()
    if (nextIndex === current.fromIndex) return
    void runAction(() => moveItem(course.id, type, id, { toIndex: nextIndex }))
  }

  const moduleDropClass = (moduleIndex) => {
    if (over?.kind !== 'module') return ''
    if (over.insertIndex === moduleIndex) return ' module--drop-before'
    if (over.insertIndex === moduleIndex + 1) return ' module--drop-after'
    return ''
  }

  const itemDropClass = (moduleId, itemIndex, itemCount) => {
    if (over?.kind !== 'item' || over.moduleId !== moduleId) return ''
    if (over.insertIndex === itemIndex) return ' srow--drop-before'
    if (over.insertIndex === itemIndex + 1 && itemIndex === itemCount - 1) return ' srow--drop-after'
    return ''
  }

  return (
    <div className="structure">
      {course.modules.length === 0 && (
        <p className="structure__empty">В курсе пока нет модулей. Добавьте первый, чтобы собрать программу.</p>
      )}

      {course.modules.map((module, moduleIndex) => {
        const editing = renaming?.id === module.id
        const moduleDragging = drag?.kind === 'module' && drag.id === module.id
        return (
          <section
            key={module.id}
            className={`module${moduleDragging ? ' module--dragging' : ''}${moduleDropClass(moduleIndex)}`}
            aria-label={module.title}
            onDragOver={(event) => onModuleDragOver(event, moduleIndex)}
            onDrop={(event) => {
              event.preventDefault()
              commitModuleDrop()
            }}
          >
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
                    maxLength={200}
                    value={renaming.title}
                    onChange={(event) => setRenaming({ id: module.id, title: event.target.value })}
                    autoFocus
                    onFocus={(event) => event.target.select()}
                  />
                  <Button
                    kind="dark"
                    size="sm"
                    type="submit"
                    disabled={busy || !renaming.title.trim() || renaming.title.trim().length > 200}
                  >
                    Готово
                  </Button>
                  <Button kind="ghost" size="sm" onClick={() => setRenaming(null)}>
                    Отмена
                  </Button>
                </form>
              ) : (
                <>
                  {!readOnly && (
                    <button
                      type="button"
                      className="drag-handle"
                      aria-label={`Переместить модуль «${module.title}». Перетащите или стрелки вверх/вниз`}
                      title="Перетащить"
                      draggable={!busy}
                      disabled={busy}
                      onDragStart={(event) => beginModuleDrag(event, module, moduleIndex)}
                      onDragEnd={clearDnD}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowUp' && moduleIndex > 0) {
                          event.preventDefault()
                          void runAction(() => moveModule(course.id, module.id, -1))
                        }
                        if (event.key === 'ArrowDown' && moduleIndex < course.modules.length - 1) {
                          event.preventDefault()
                          void runAction(() => moveModule(course.id, module.id, 1))
                        }
                      }}
                    >
                      <DragHandle />
                    </button>
                  )}
                  <h3 className="module__title">{module.title}</h3>
                  {!readOnly && (
                    <span className="module__tools">
                      <button type="button" className="tbtn" onClick={() => startRename(module)}>
                        Изменить
                      </button>
                      <ConfirmButton
                        ariaLabel={`Удалить модуль «${module.title}»`}
                        question={module.items.length ? `Удалить с ${module.items.length} эл.?` : 'Удалить?'}
                        onConfirm={() => runAction(() => deleteModule(course.id, module.id))}
                      />
                    </span>
                  )}
                </>
              )}
            </div>

            <div
              className="module__box"
              onDragOver={(event) => onModuleBoxDragOver(event, module.id, module.items.length)}
              onDrop={(event) => {
                if (dragRef.current?.kind === 'item' && dragRef.current.moduleId === module.id) {
                  event.preventDefault()
                  event.stopPropagation()
                  commitItemDrop()
                }
              }}
            >
              {module.items.length === 0 && <div className="module__empty">В модуле пока пусто</div>}
              {module.items.map((item, index) => {
                const key = itemKeyOf(item)
                const selected = key === selectedKey
                const itemDragging = drag?.kind === 'item' && drag.id === item.id && drag.type === item.type
                return (
                  <div
                    key={key}
                    className={`${selected ? 'srow srow--selected' : 'srow'}${itemDragging ? ' srow--dragging' : ''}${itemDropClass(module.id, index, module.items.length)}`}
                    onDragOver={(event) => {
                      event.stopPropagation()
                      onItemDragOver(event, module.id, index)
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      commitItemDrop()
                    }}
                  >
                    {!readOnly && (
                      <button
                        type="button"
                        className="drag-handle"
                        aria-label={`Переместить «${item.title || 'Без названия'}». Перетащите или стрелки вверх/вниз`}
                        title="Перетащить"
                        draggable={!busy}
                        disabled={busy}
                        onDragStart={(event) => beginItemDrag(event, module.id, item, index)}
                        onDragEnd={clearDnD}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowUp' && index > 0) {
                            event.preventDefault()
                            void runAction(() => moveItem(course.id, item.type, item.id, -1))
                          }
                          if (event.key === 'ArrowDown' && index < module.items.length - 1) {
                            event.preventDefault()
                            void runAction(() => moveItem(course.id, item.type, item.id, 1))
                          }
                        }}
                      >
                        <DragHandle />
                      </button>
                    )}
                    <span className="srow__type" style={{ color: typeTone[item.type] }}>
                      {typeLabels[item.type]}
                    </span>
                    <button
                      type="button"
                      className="srow__title"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => onSelect(key)}
                    >
                      {item.title || 'Без названия'}
                    </button>
                    {item.type === 'homework' && (attachCounts[item.id] ?? 0) > 0 && (
                      <span className="srow__files">
                        {pluralize(attachCounts[item.id], 'файл', 'файла', 'файлов')}
                      </span>
                    )}
                    <span className="srow__tools">
                      <button type="button" className="tbtn" onClick={() => onSelect(key)}>
                        {readOnly ? 'Открыть' : 'Изменить'}
                      </button>
                      {!readOnly && (
                        <ConfirmButton
                          ariaLabel={`Удалить «${item.title}»`}
                          onConfirm={() =>
                            runAction(async () => {
                              await deleteItem(course.id, item.type, item.id)
                              if (selected) onSelect(null)
                            })
                          }
                        />
                      )}
                    </span>
                  </div>
                )
              })}
            </div>

            {!readOnly && (
              <div className="module__add">
                <Button kind="ghost" size="sm" disabled={busy} onClick={() => handleAddItem(module.id, 'lesson')}>
                  + Урок
                </Button>
                <Button kind="ghost" size="sm" disabled={busy} onClick={() => handleAddItem(module.id, 'test')}>
                  + Тест
                </Button>
                <Button kind="ghost" size="sm" disabled={busy} onClick={() => handleAddItem(module.id, 'homework')}>
                  + Домашнее задание
                </Button>
              </div>
            )}
          </section>
        )
      })}

      {!readOnly && (
        <Button kind="secondary" disabled={busy} onClick={handleAddModule}>
          + Добавить модуль
        </Button>
      )}
    </div>
  )
}
