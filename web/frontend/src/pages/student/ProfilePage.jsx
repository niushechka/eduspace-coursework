import { useId, useState } from 'react'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import PageHeader from '../../components/PageHeader'
import ProfileCards from '../../components/ProfileCards'
import StudentLayout from '../../components/StudentLayout'
import { useAuth } from '../../context/useAuth'
import './ProfilePage.css'

export default function ProfilePage() {
  const { user, avatarUrl, setAvatarUrl } = useAuth()
  const photoId = useId()

  const [photoError, setPhotoError] = useState('')

  const handlePhoto = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setPhotoError('Выберите файл изображения')
      return
    }
    setPhotoError('')
    if (avatarUrl) URL.revokeObjectURL(avatarUrl)
    setAvatarUrl(URL.createObjectURL(file))
  }

  const removePhoto = () => {
    if (avatarUrl) URL.revokeObjectURL(avatarUrl)
    setAvatarUrl(null)
  }

  const fullName = [user.lastName, user.firstName, user.middleName].filter(Boolean).join(' ')

  return (
    <StudentLayout>
      <PageHeader title="Профиль" />

      <div className="profile">
        <div className="profile__col">
          <ProfileCards
            head={
              <div className="profile__head">
                <Avatar name={fullName} size={72} src={avatarUrl} />
                <div>
                  <div className="profile__name">{fullName}</div>
                  <div className="profile__role">Студент · {user.since}</div>
                  <div className="profile__photo-actions">
                    <label htmlFor={photoId} className="btn btn--secondary btn--sm">
                      Загрузить фото
                    </label>
                    <input
                      id={photoId}
                      type="file"
                      accept="image/*"
                      className="visually-hidden"
                      onChange={handlePhoto}
                    />
                    <Button kind="ghost" size="sm" onClick={removePhoto} disabled={!avatarUrl}>
                      Удалить
                    </Button>
                  </div>
                  {photoError && (
                    <p className="profile__error" role="alert">
                      {photoError}
                    </p>
                  )}
                </div>
              </div>
            }
          />
        </div>
      </div>
    </StudentLayout>
  )
}
