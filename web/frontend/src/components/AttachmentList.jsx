import { useState } from 'react'
import { canOpenAttachment, downloadAttachment, getExtension, openAttachment } from '../api/attachments'
import { formatSize } from '../utils/format'
import ConfirmButton from './teacher/ConfirmButton'
import './Attachments.css'

const kinds = {
  doc: ['doc', 'docx', 'txt', 'md', 'pdf'],
  table: ['xls', 'xlsx', 'csv', 'json'],
  slides: ['ppt', 'pptx'],
  archive: ['zip', 'rar', '7z'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'svg'],
  design: ['fig', 'sketch', 'psd', 'ai'],
}

const kindOf = (ext) => Object.keys(kinds).find((kind) => kinds[kind].includes(ext)) ?? 'doc'

/** Иконка файла: «листок» с загнутым углом и подписью расширения, цвет — по типу файла. */
export function FileIcon({ name }) {
  const ext = getExtension(name)
  return (
    <span className={`fileicon fileicon--${kindOf(ext)}`} aria-hidden="true">
      <svg viewBox="0 0 28 34" width="28" height="34" focusable="false">
        <path d="M2 1.5h16l8 8V32.5H2z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M18 1.5v8h8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <span className="fileicon__ext">{ext.slice(0, 4)}</span>
    </span>
  )
}

/**
 * Список вложений. Без onRemove — режим просмотра (студент): только «Скачать».
 * С onRemove — режим редактирования (преподаватель): «Открыть» / «Скачать» / «Удалить».
 */
export default function AttachmentList({ items, onRemove, label = 'Прикреплённые файлы' }) {
  const [error, setError] = useState('')

  const run = (action) => async () => {
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось выполнить действие с файлом')
    }
  }

  return (
    <>
      <ul className="attach__list" aria-label={label}>
        {items.map((file) => (
          <li key={file.id} className="attach__item">
            <FileIcon name={file.name} />
            <span className="attach__info">
              <span className="attach__name">{file.name}</span>
              <span className="attach__size">{formatSize(file.size)}</span>
            </span>
            <span className="attach__tools">
              {onRemove && canOpenAttachment(file) && (
                <button
                  type="button"
                  className="attach__btn"
                  aria-label={`Открыть файл «${file.name}»`}
                  onClick={run(() => openAttachment(file))}
                >
                  Открыть
                </button>
              )}
              <button
                type="button"
                className="attach__btn"
                aria-label={`Скачать файл «${file.name}»`}
                onClick={run(() => downloadAttachment(file))}
              >
                Скачать
              </button>
              {onRemove && (
                <ConfirmButton
                  ariaLabel={`Удалить файл «${file.name}»`}
                  question="Удалить?"
                  onConfirm={run(() => onRemove(file.id))}
                />
              )}
            </span>
          </li>
        ))}
      </ul>
      {error && (
        <p className="attach__error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
