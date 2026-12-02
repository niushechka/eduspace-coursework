import ConfirmDialog from './ConfirmDialog'
import { enrollDialogFor } from '../utils/enrollDialog'

/** ConfirmDialog записи на курс: тексты из enrollDialogFor. */
export default function EnrollConfirmDialog({ course, account, busy, onCancel, onConfirm }) {
  if (!course) return null
  const dialog = enrollDialogFor(account, course.title)
  return (
    <ConfirmDialog
      title={dialog.title}
      message={dialog.message}
      cancelLabel="Отмена"
      confirmLabel={dialog.confirmLabel}
      confirmKind="dark"
      busy={busy}
      busyLabel={dialog.busyLabel}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}
