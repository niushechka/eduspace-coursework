import { useId, useRef, useState } from 'react'
import {
  LESSON_VIDEO_EXTENSIONS,
  MAX_LESSON_VIDEO_MB,
  readVideoDurationSeconds,
  validateLessonVideoFile,
} from '../../api/teacher'
import AttachmentsEditor from '../../components/AttachmentsEditor'
import Button from '../../components/Button'
import Check from '../../components/Check'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { ANSWER_FORMATS, normalizeFormats } from '../../utils/answerFormats'
import {
  moscowDateString,
  moscowDateYearsFromNow,
  validateHomework,
  validateLesson,
} from '../../utils/teacher'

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
export function SaveRow({ saved, saving = false, label = 'Сохранить' }) {
  return (
    <div className="editor__actions">
      <Button kind="dark" type="submit" disabled={saving}>
        {saving ? 'Сохраняем…' : label}
      </Button>
      {saved && (
        <span className="editor__saved" role="status">
          Сохранено
        </span>
      )}
    </div>
  )
}

export function LessonEditor({ item, readOnly, onSave, onDelete, onUploadVideo, onRemoveVideo }) {
  const [values, setValues] = useState({
    title: item.title ?? '',
    minutes: String(item.minutes ?? 15),
    content: item.content ?? '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [videoBusy, setVideoBusy] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [videoDone, setVideoDone] = useState('')
  const [dragging, setDragging] = useState(false)
  const videoInputRef = useRef(null)
  const videoHintId = useId()

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving || videoBusy) return
    const nextErrors = validateLesson(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setSaving(true)
    try {
      await onSave({ title: values.title.trim(), minutes: Number(values.minutes), content: values.content })
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        minutes: fields.minutes ?? '',
        form: !fields.title && !fields.minutes ? err?.message ?? 'Не удалось сохранить урок' : '',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  const uploadVideo = async (list) => {
    const file = Array.from(list ?? [])[0]
    if (!file || readOnly || !onUploadVideo) return
    const problem = validateLessonVideoFile(file)
    if (problem) {
      setVideoError(problem)
      setVideoDone('')
      return
    }
    setVideoBusy(true)
    setVideoError('')
    setVideoDone('')
    try {
      let durationSeconds
      try {
        durationSeconds = await readVideoDurationSeconds(file)
      } catch {
        durationSeconds = undefined
      }
      const updated = await onUploadVideo(file, durationSeconds)
      if (updated?.minutes != null) {
        setValues((prev) => ({ ...prev, minutes: String(updated.minutes) }))
      }
      setVideoDone(
        durationSeconds
          ? `Видео загружено, длительность урока: ${updated.minutes} мин`
          : 'Видео загружено',
      )
      setSaved(false)
    } catch (err) {
      setVideoError(err?.fields?.video ?? err?.message ?? 'Не удалось загрузить видео')
    } finally {
      setVideoBusy(false)
    }
  }

  const removeVideo = async () => {
    if (readOnly || !onRemoveVideo || videoBusy) return
    setVideoBusy(true)
    setVideoError('')
    setVideoDone('')
    try {
      await onRemoveVideo()
      setVideoDone('Видео удалено. Длительность урока не изменена — при необходимости поправьте вручную.')
      setSaved(false)
    } catch (err) {
      setVideoError(err?.message ?? 'Не удалось удалить видео')
    } finally {
      setVideoBusy(false)
    }
  }

  const pickVideo = () => {
    if (!readOnly && !videoBusy) videoInputRef.current?.click()
  }

  const hasVideo = Boolean(item.videoUrl)

  return (
    <form onSubmit={handleSubmit} noValidate>
      <EditorHead
        eyebrow="Редактор урока"
        title={item.title}
        readOnly={readOnly}
        deleteLabel="Удалить урок"
        onDelete={onDelete}
      />
      <fieldset className="editor__set" disabled={readOnly || saving || videoBusy}>
        <div className="editor__row">
          <Field
            label="Название урока"
            maxLength={200}
            value={values.title}
            onChange={setValue('title')}
            error={errors.title}
          />
          <Field
            className="editor__narrow"
            label="Длительность, мин"
            type="number"
            min="1"
            max="600"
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
          hint="Текст урока и примеры кода (блоки ```...```)."
        />
      </fieldset>

      <section className="attach" aria-labelledby={`${videoHintId}-title`}>
        <div className="attach__head">
          <h3 className="attach__title" id={`${videoHintId}-title`}>
            Видео урока
          </h3>
        </div>
        <p className="attach__hint" id={videoHintId}>
          Загрузите запись занятия (mp4 или webm), до {MAX_LESSON_VIDEO_MB} МБ.
        </p>

        {hasVideo ? (
          <div className="attach__list">
            <div className="attach__item">
              <div className="attach__info">
                <span className="attach__name">
                  {item.hasUploadedVideo ? 'Загруженный файл' : 'Внешняя ссылка'}
                </span>
                <span className="attach__size">
                  {item.hasUploadedVideo ? 'Студенты увидят плеер на странице урока' : item.videoUrl}
                </span>
              </div>
              {!readOnly && (
                <div className="attach__tools">
                  <button type="button" className="attach__btn" onClick={pickVideo} disabled={videoBusy}>
                    Заменить
                  </button>
                  <button type="button" className="attach__btn" onClick={removeVideo} disabled={videoBusy}>
                    Удалить
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          !readOnly && (
            <div
              className={dragging ? 'attach__drop attach__drop--on' : 'attach__drop'}
              role="button"
              tabIndex={0}
              aria-label="Перетащите видео сюда или нажмите, чтобы выбрать файл"
              aria-describedby={videoHintId}
              aria-disabled={videoBusy}
              onClick={pickVideo}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  pickVideo()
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
                uploadVideo(event.dataTransfer.files)
              }}
            >
              <div className="attach__drop-title">{videoBusy ? 'Загружаем видео…' : 'Перетащите видео сюда'}</div>
              <div className="attach__drop-sub">или нажмите, чтобы выбрать файл ({LESSON_VIDEO_EXTENSIONS.join(', ')})</div>
            </div>
          )
        )}

        {!readOnly && (
          <input
            ref={videoInputRef}
            type="file"
            tabIndex={-1}
            aria-hidden="true"
            className="visually-hidden"
            accept={LESSON_VIDEO_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
            onChange={(event) => {
              uploadVideo(event.target.files)
              event.target.value = ''
            }}
          />
        )}

        {videoDone && (
          <p className="attach__done" role="status">
            {videoDone}
          </p>
        )}
        {videoError && (
          <p className="attach__error" role="alert">
            {videoError}
          </p>
        )}
      </section>

      {errors.form && (
        <p className="editor__error" role="alert">
          {errors.form}
        </p>
      )}
      {!readOnly && <SaveRow saved={saved} saving={saving || videoBusy} />}
    </form>
  )
}

export function HomeworkEditor({ item, readOnly, onSave, onDelete }) {
  const [values, setValues] = useState({
    title: item.title ?? '',
    description: item.description ?? '',
    due: item.due ?? '',
    max: String(item.max ?? 10),
    answerFormats: normalizeFormats(item.answerFormats),
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const setValue = (name) => (event) => {
    setValues((prev) => ({ ...prev, [name]: event.target.value }))
    setErrors((prev) => ({ ...prev, [name]: '', form: '' }))
    setSaved(false)
  }

  const toggleFormat = (format) => (event) => {
    const checked = event.target.checked
    setValues((prev) => {
      const set = new Set(prev.answerFormats)
      if (checked) set.add(format)
      else set.delete(format)
      return { ...prev, answerFormats: ANSWER_FORMATS.map((f) => f.value).filter((v) => set.has(v)) }
    })
    setErrors((prev) => ({ ...prev, answerFormats: '', form: '' }))
    setSaved(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validateHomework(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setSaving(true)
    try {
      await onSave({
        title: values.title.trim(),
        description: values.description.trim(),
        due: values.due,
        max: Number(values.max),
        answerFormats: values.answerFormats,
      })
      setSaved(true)
    } catch (err) {
      const fields = err?.fields ?? {}
      setErrors({
        title: fields.title ?? '',
        description: fields.description ?? '',
        due: fields.due ?? '',
        max: fields.max ?? fields.maxScore ?? '',
        answerFormats: fields.answerFormats ?? '',
        form:
          !fields.title && !fields.description && !fields.due && !fields.max && !fields.maxScore && !fields.answerFormats
            ? err?.message ?? 'Не удалось сохранить задание'
            : '',
      })
      setSaved(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <EditorHead
          eyebrow="Редактор домашнего задания"
          color="var(--flame-text)"
          title={item.title}
          readOnly={readOnly}
          deleteLabel="Удалить задание"
          onDelete={onDelete}
        />
        <fieldset className="editor__set" disabled={readOnly || saving}>
          <Field
            label="Название"
            maxLength={200}
            value={values.title}
            onChange={setValue('title')}
            error={errors.title}
          />
          <Field
            multiline
            rows={6}
            label="Условие задания"
            maxLength={10_000}
            value={values.description}
            onChange={setValue('description')}
            error={errors.description}
          />
          <div className="editor__row">
            <Field
              label="Дедлайн"
              type="date"
              value={values.due}
              onChange={setValue('due')}
              error={errors.due}
              min={moscowDateString()}
              max={moscowDateYearsFromNow()}
              required
            />
            <Field
              className="editor__narrow"
              label="Максимальный балл"
              type="number"
              min="1"
              max="100"
              inputMode="numeric"
              value={values.max}
              onChange={setValue('max')}
              error={errors.max}
            />
          </div>
          <fieldset className="editor__formats" aria-describedby="answer-formats-hint">
            <legend className="field__label">Формат ответа студента</legend>
            <div className="editor__formats-list">
              {ANSWER_FORMATS.map((format) => (
                <Check
                  key={format.value}
                  checked={values.answerFormats.includes(format.value)}
                  onChange={toggleFormat(format.value)}
                >
                  <span className="editor__format">
                    <span>{format.label}</span>
                    <span className="editor__format-ext">
                      {format.extensions.length > 0
                        ? format.extensions.map((e) => `.${e}`).join(', ')
                        : 'без файла, ответ вводится в поле'}
                    </span>
                  </span>
                </Check>
              ))}
            </div>
            {errors.answerFormats ? (
              <span className="field__error" role="alert">
                {errors.answerFormats}
              </span>
            ) : (
              <span className="field__hint" id="answer-formats-hint">
                Студент сможет прислать ответ только в выбранных видах. Нужен хотя бы один.
              </span>
            )}
          </fieldset>
        </fieldset>
        {errors.form && (
          <p className="editor__error" role="alert">
            {errors.form}
          </p>
        )}
        {!readOnly && <SaveRow saved={saved} saving={saving} />}
      </form>
      <AttachmentsEditor homeworkId={item.id} readOnly={readOnly} />
    </>
  )
}
