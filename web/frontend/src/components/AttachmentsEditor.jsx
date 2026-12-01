import { useId, useRef, useState } from 'react'
import { ALLOWED_EXTENSIONS, MAX_FILES, MAX_FILE_MB } from '../api/attachments'
import { useAttachments } from '../hooks/useAttachments'
import { pluralize } from '../utils/format'
import AttachmentList from './AttachmentList'
import Button from './Button'
import './Attachments.css'

/**
 * Блок «Материалы к заданию» в редакторе ДЗ преподавателя.
 * Файлы сохраняются сразу при добавлении (не зависят от кнопки «Сохранить» формы).
 */
export default function AttachmentsEditor({ homeworkId, readOnly = false }) {
  const { items, loading, error: loadError, add, remove } = useAttachments(homeworkId)
  const inputRef = useRef(null)
  const hintId = useId()
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState([])
  const [done, setDone] = useState('')

  const full = items.length >= MAX_FILES

  const upload = async (list) => {
    const files = Array.from(list)
    if (files.length === 0 || readOnly) return
    setBusy(true)
    setDone('')
    try {
      const { added, errors } = await add(files)
      setProblems(errors)
      if (added.length) setDone(`Добавлено: ${pluralize(added.length, 'файл', 'файла', 'файлов')}`)
    } catch (reason) {
      setProblems([reason instanceof Error ? reason.message : 'Не удалось сохранить файлы'])
    } finally {
      setBusy(false)
    }
  }

  const pick = () => {
    if (!readOnly && !busy) inputRef.current?.click()
  }

  const handleRemove = async (id) => {
    setProblems([])
    setDone('')
    await remove(id)
  }

  return (
    <section className="attach" aria-labelledby={`${hintId}-title`}>
      <div className="attach__head">
        <h3 className="attach__title" id={`${hintId}-title`}>
          Материалы к заданию
        </h3>
        <span className="attach__count">
          {items.length} из {MAX_FILES}
        </span>
      </div>
      <p className="attach__hint" id={hintId}>
        Файлы, которые студент использует при выполнении: шаблоны, данные, макеты. До {MAX_FILES} файлов, каждый
        до {MAX_FILE_MB} МБ. Типы: {ALLOWED_EXTENSIONS.join(', ')}.
      </p>

      {!readOnly && (
        <>
          <div
            className={dragging ? 'attach__drop attach__drop--on' : 'attach__drop'}
            role="button"
            tabIndex={0}
            aria-label="Перетащите файлы сюда или нажмите, чтобы выбрать на компьютере"
            aria-describedby={hintId}
            aria-disabled={busy || full}
            onClick={pick}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                pick()
              }
            }}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              upload(event.dataTransfer.files)
            }}
          >
            <div className="attach__drop-title">{busy ? 'Сохраняем файлы…' : 'Перетащите файлы сюда'}</div>
            <div className="attach__drop-sub">или нажмите, чтобы выбрать на компьютере</div>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            className="visually-hidden"
            accept={ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
            onChange={(event) => {
              upload(event.target.files)
              event.target.value = ''
            }}
          />
          <div className="attach__actions">
            <Button kind="secondary" size="sm" onClick={pick} disabled={busy} aria-label="Прикрепить файлы к заданию">
              Прикрепить файлы
            </Button>
            {done && (
              <span className="attach__done" role="status">
                {done}
              </span>
            )}
          </div>
        </>
      )}

      {problems.length > 0 && (
        <ul className="attach__problems" role="alert">
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {loadError && (
        <p className="attach__error" role="alert">
          {loadError}
        </p>
      )}

      {loading ? (
        <p className="attach__empty">Загружаем список файлов…</p>
      ) : items.length === 0 ? (
        <p className="attach__empty">Файлов пока нет.</p>
      ) : (
        <AttachmentList items={items} onRemove={readOnly ? undefined : handleRemove} />
      )}
    </section>
  )
}
