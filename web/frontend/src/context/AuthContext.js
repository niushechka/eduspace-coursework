import { createContext } from 'react'

/**
 * Контекст сессии:
 * { user, ready, accessToken, notice, clearNotice, login, register, logout, updateProfile, refreshProfile, applyUser, closeSessionForBlock, setSessionNotice, changePassword, uploadAvatar, removeAvatar, avatarUrl }.
 * user.role — 'student' | 'teacher' | 'admin', user.status — 'active' | 'pending' | 'blocked'.
 * avatarUrl — data URL фото профиля или null; uploadAvatar(dataUrl)/removeAvatar() обновляют пользователя.
 * ready=false, пока при загрузке идёт восстановление сессии (refresh).
 * login/updateProfile/changePassword возвращают { ok, user? } или { ok: false, error, fields?, code }.
 * register — { ok, user, message } без открытия сессии (нужно подтвердить email).
 */
export const AuthContext = createContext(null)
