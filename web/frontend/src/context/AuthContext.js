import { createContext } from 'react'

/**
 * Контекст сессии:
 * { user, ready, notice, clearNotice, login, register, logout, updateProfile, changePassword, avatarUrl, setAvatarUrl }.
 * user.role — 'student' | 'teacher' | 'admin', user.status — 'active' | 'pending' | 'blocked'.
 * ready=false, пока при загрузке идёт восстановление сессии (refresh).
 * login/register/updateProfile/changePassword возвращают { ok, user? } или { ok: false, error, fields?, code }.
 */
export const AuthContext = createContext(null)
