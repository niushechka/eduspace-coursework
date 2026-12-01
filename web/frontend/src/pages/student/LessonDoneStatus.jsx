import { useEffect, useId, useRef, useState } from 'react'
import Button from '../../components/Button'
import Tag from '../../components/Tag'
import './LessonDoneStatus.css'

/**
 * Статус «Пройден» и отмена отметки с inline-подтверждением (без alert/confirm).
 * Фокус: при открытии подтверждения — на «Отмена», после отмены — обратно на «Отменить отметку».
 */
export default function LessonDoneStatus({ canUndo, onUndo, undoRef }) {
  const [confirming, setConfirming] = useState(false)
  const cancelRef = useRef(null)
  const returnFocus = useRef(false)
  const hintId = useId()

  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus()
    } else if (returnFocus.current) {
      returnFocus.current = false
      undoRef.current?.focus()
    }
  }, [confirming, undoRef])

  const cancel = () => {
    returnFocus.current = true
    setConfirming(false)
  }

  return (
    <div className="done-status">
      <Tag tone="blue">Пройден</Tag>
      {confirming ? (
        <div className="done-status__confirm" role="group" aria-label="Подтверждение отмены отметки">
          <span className="done-status__question">Снять отметку «пройден»?</span>
          <Button kind="secondary" size="sm" onClick={onUndo} aria-label="Да, снять отметку «пройден»">
            Да
          </Button>
          <Button
            kind="secondary"
            size="sm"
            onClick={cancel}
            ref={cancelRef}
            aria-label="Отмена, оставить урок пройденным"
          >
            Отмена
          </Button>
        </div>
      ) : (
        <>
          <Button
            kind="secondary"
            size="sm"
            ref={undoRef}
            disabled={!canUndo}
            aria-label="Отменить отметку «пройден» для этого урока"
            aria-describedby={canUndo ? undefined : hintId}
            onClick={() => setConfirming(true)}
          >
            Отменить отметку
          </Button>
          {!canUndo && (
            <span id={hintId} className="done-status__hint">
              Нельзя отменить: пройден следующий материал/тест
            </span>
          )}
        </>
      )}
    </div>
  )
}
