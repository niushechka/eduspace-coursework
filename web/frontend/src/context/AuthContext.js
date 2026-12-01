import { createContext } from 'react'

/**
 * Контекст сессии:
 * { user, ready, notice, clearNotice, login, register, logout, updateProfile, changePassword, uploadAvatar, removeAvatar, avatarUrl }.
 * user.role — 'student' | 'teacher' | 'admin', user.status — 'active' | 'pending' | 'blocked'.
 * avatarUrl — data URL фото профиля или null; uploadAvatar(dataUrl)/removeAvatar() обновляют пользователя.
 * ready=false, пока при загрузке идёт восстановление сессии (refresh).
 * login/register/updateProfile/changePassword возвращают { ok, user? } или { ok: false, error, fields?, code }.
 */
export const AuthContext = createContext(null)
