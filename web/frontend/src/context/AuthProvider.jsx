import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, bindAuth, getRefreshFailureCode, refreshSession } from '../api/http'
import { saveProfileExtras, toSessionUser } from '../api/mappers'
import { AuthContext } from './AuthContext'

const SESSION_NOTICES = {
  blocked: 'Учётная запись заблокирована. Обратитесь к администратору.',
  expired: 'Сессия завершена. Войдите заново.',
}

/** Ошибка API → { ok: false, error, fields, code } для форм. */
function toFailure(error) {
  if (error.status === 429) {
    const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null
    return {
      ok: false,
      code: error.code,
      error: minutes
        ? `Слишком много попыток. Повторите через ${minutes} мин.`
        : 'Слишком много попыток. Повторите позже.',
    }
  }
  return { ok: false, code: error.code, status: error.status, error: error.message, fields: error.fields }
}

/**
 * Сессия на реальном API. Access-токен хранится только в состоянии (и в ref для HTTP-клиента),
 * refresh-токен — в httpOnly cookie. При старте приложение пробует refresh: 200 — пользователь залогинен.
 */
export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [accessToken, setAccessToken] = useState(null)
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('')
  const tokenRef = useRef(null)

  const setToken = useCallback((token) => {
    tokenRef.current = token
    setAccessToken(token)
  }, [])

  const openSession = useCallback(
    (data) => {
      setToken(data.accessToken)
      const profile = toSessionUser(data.user)
      setUser(profile)
      setNotice('')
      return profile
    },
    [setToken],
  )

  const closeSession = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [setToken])

  /** Закрыть сессию без текста notice (notice выставит модалка блокировки / RealtimeProvider). */
  const closeSessionForBlock = useCallback(() => {
    closeSession()
  }, [closeSession])

  /** Установить сообщение на экране входа (после блокировки / истечения сессии). */
  const setSessionNotice = useCallback((reason, customMessage) => {
    if (customMessage) setNotice(customMessage)
    else setNotice(SESSION_NOTICES[reason] ?? SESSION_NOTICES.expired)
  }, [])

  // HTTP-клиент берёт токен из памяти и сообщает о потере сессии
  useEffect(() => {
    bindAuth({
      getToken: () => tokenRef.current,
      setToken,
      onSessionLost: (reason) => {
        closeSession()
        setNotice(SESSION_NOTICES[reason] ?? SESSION_NOTICES.expired)
      },
    })
  }, [setToken, closeSession])

  // Восстановление сессии при загрузке страницы
  useEffect(() => {
    let active = true
    refreshSession()
      .then((data) => {
        if (!active) return
        if (data) openSession(data)
        else if (getRefreshFailureCode() === 'ACCOUNT_BLOCKED') setNotice(SESSION_NOTICES.blocked)
      })
      .catch(() => {
        // сервер недоступен — остаёмся гостем
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [openSession])

  const login = useCallback(
    async (email, password, remember = true) => {
      try {
        const data = await api.post('/api/auth/login', { email: email.trim(), password, remember }, { auth: false })
        return { ok: true, user: openSession(data) }
      } catch (error) {
        return toFailure(error)
      }
    },
    [openSession],
  )

  const register = useCallback(async (values) => {
    try {
      const body = {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
      }
      const middleName = values.middleName.trim()
      if (middleName) body.middleName = middleName
      const data = await api.post('/api/auth/register', body, { auth: false })
      // сессию не открываем — сначала подтверждение email
      return { ok: true, user: data.user, message: data.message }
    } catch (error) {
      return toFailure(error)
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout', undefined, { auth: false })
    } catch {
      // даже если сервер недоступен, локальную сессию закрываем
    }
    closeSession()
    setNotice('')
  }, [closeSession])

  /**
   * Мержит ответ API в текущую сессию без полной перезагрузки страницы.
   * Поля вроде avatarUrl, которых нет в ответе (например admin PATCH без avatar), сохраняем.
   */
  const applyUser = useCallback((apiUser) => {
    if (!apiUser) return null
    setUser((prev) => {
      const next = toSessionUser({
        ...(prev ?? {}),
        ...apiUser,
        avatarUrl: apiUser.avatarUrl !== undefined ? apiUser.avatarUrl : (prev?.avatarUrl ?? null),
        createdAt: apiUser.createdAt ?? prev?.createdAt,
      })
      return next
    })
    return true
  }, [])

  /** Имя и отчество — через PATCH /api/auth/me; телефон и «О себе» пока только локально. */
  const updateProfile = useCallback(
    async (patch) => {
      try {
        const data = await api.patch('/api/auth/me', {
          firstName: patch.firstName,
          lastName: patch.lastName,
          middleName: patch.middleName,
        })
        saveProfileExtras(data.user.id, { phone: patch.phone, about: patch.about })
        const profile = toSessionUser(data.user)
        setUser(profile)
        return { ok: true, user: profile }
      } catch (error) {
        return toFailure(error)
      }
    },
    [],
  )

  /** Подтянуть профиль с сервера (после правок админом своего аккаунта и т.п.). */
  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.get('/api/auth/me')
      const profile = toSessionUser(data.user)
      setUser(profile)
      return { ok: true, user: profile }
    } catch (error) {
      return toFailure(error)
    }
  }, [])

  /** Фото профиля: dataUrl — уже сжатый клиентом JPEG; сервер возвращает обновлённого пользователя. */
  const uploadAvatar = useCallback(async (dataUrl) => {
    try {
      const data = await api.put('/api/auth/me/avatar', { image: dataUrl })
      setUser(toSessionUser(data.user))
      return { ok: true }
    } catch (error) {
      return toFailure(error)
    }
  }, [])

  const removeAvatar = useCallback(async () => {
    try {
      const data = await api.delete('/api/auth/me/avatar')
      setUser(toSessionUser(data.user))
      return { ok: true }
    } catch (error) {
      return toFailure(error)
    }
  }, [])

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword })
      return { ok: true }
    } catch (error) {
      return toFailure(error)
    }
  }, [])

  const clearNotice = useCallback(() => setNotice(''), [])

  const value = useMemo(
    () => ({
      user,
      ready,
      accessToken,
      notice,
      clearNotice,
      login,
      register,
      logout,
      updateProfile,
      refreshProfile,
      applyUser,
      closeSessionForBlock,
      setSessionNotice,
      changePassword,
      uploadAvatar,
      removeAvatar,
      avatarUrl: user?.avatarUrl ?? null,
    }),
    [
      user,
      ready,
      accessToken,
      notice,
      clearNotice,
      login,
      register,
      logout,
      updateProfile,
      refreshProfile,
      applyUser,
      closeSessionForBlock,
      setSessionNotice,
      changePassword,
      uploadAvatar,
      removeAvatar,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
