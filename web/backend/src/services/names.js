/** ФИО пользователя для уведомлений, DTO и писем. */
export const fullName = (u) => [u.lastName, u.firstName, u.middleName].filter(Boolean).join(' ')

/** «Фамилия Имя» без отчества. */
export const shortName = (u) => [u.lastName, u.firstName].filter(Boolean).join(' ')
