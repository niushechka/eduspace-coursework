import { useId, useRef, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { AVATAR_TYPES, fileToAvatarDataUrl, validateAvatarFile } from '../utils/avatarImage'
import Avatar from './Avatar'
import Button from './Button'
import './AvatarUploader.css'

/** Блок «Фото профиля»: большой аватар, загрузка (выбор файла или перетаскивание) и удаление. */
export default function AvatarUploader({ name, caption }) {
  const { avatarUrl, uploadAvatar, removeAvatar } = useAuth()
  const inputId = useId()
  const inputRef = useRef(null)
  const [busy, setBusy] = useState('') // '' | 'upload' | 'remove'
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  const handleFile = async (file) => {
    if (busy) return
    const problem = validateAvatarFile(file)
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    setBusy('upload')
    try {
      const dataUrl = await fileToAvatarDataUrl(file)
      const result = await uploadAvatar(dataUrl)
      if (!result.ok) setError(result.error ?? 'Не удалось сохранить фото. Попробуйте ещё раз.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const handleRemove = async () => {
    if (busy) return
    setError('')
    setBusy('remove')
    const result = await removeAvatar()
    setBusy('')
    if (!result.ok) setError(result.error ?? 'Не удалось удалить фото. Попробуйте ещё раз.')
  }

  const handleChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) handleFile(file)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    handleFile(event.dataTransfer.files?.[0])
  }

  return (
    <div
      className={dragging ? 'avatar-uploader avatar-uploader--drag' : 'avatar-uploader'}
      onDragOver={(event) => {
        event.preventDefault()
        if (!dragging) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <Avatar name={name} size={96} src={avatarUrl} />
      <div className="avatar-uploader__body">
        <div className="avatar-uploader__name">{name}</div>
        {caption && <div className="avatar-uploader__caption">{caption}</div>}
        <div className="avatar-uploader__actions">
          <Button kind="secondary" size="sm" disabled={Boolean(busy)} onClick={() => inputRef.current?.click()}>
            {busy === 'upload' ? 'Загрузка…' : 'Загрузить фото'}
          </Button>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={AVATAR_TYPES.join(',')}
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Выбрать фото профиля"
            onChange={handleChange}
          />
          {avatarUrl && (
            <Button kind="ghost" size="sm" disabled={Boolean(busy)} onClick={handleRemove}>
              {busy === 'remove' ? 'Удаление…' : 'Удалить'}
            </Button>
          )}
        </div>
        <p className="avatar-uploader__hint">JPEG, PNG или WebP до 10 МБ. Можно перетащить файл сюда.</p>
        {error && (
          <p className="avatar-uploader__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
