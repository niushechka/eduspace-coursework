/** Всплывающее статус-сообщение админки (успех / ошибка). */
export default function AdminFlash({ flash }) {
  if (!flash) return null
  return (
    <p className={flash.error ? 'admin-flash admin-flash--error' : 'admin-flash'} role={flash.error ? 'alert' : 'status'}>
      {flash.text}
    </p>
  )
}
