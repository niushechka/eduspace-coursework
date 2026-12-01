import { useAttachments } from '../hooks/useAttachments'
import AttachmentList from './AttachmentList'
import SectionTitle from './SectionTitle'
import './Attachments.css'

/**
 * Блок «Материалы к заданию» для студента: показывается, только если преподаватель прикрепил файлы.
 * Если items передан напрямую (из ответа GET /api/homeworks/:id), лишний запрос не выполняется.
 */
export default function HomeworkMaterials({ homeworkId, items: directItems }) {
  const { items: loadedItems } = useAttachments(directItems !== undefined ? null : homeworkId)
  const items = directItems ?? loadedItems
  if (!items || items.length === 0) return null

  return (
    <section className="attach attach--student">
      <SectionTitle>Материалы к заданию</SectionTitle>
      <AttachmentList items={items} label="Материалы к заданию" />
    </section>
  )
}
