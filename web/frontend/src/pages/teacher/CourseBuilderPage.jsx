import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '../../api/useCatalog'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import Tabs from '../../components/Tabs'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { pluralize } from '../../utils/format'
import { courseCounts, courseItems, courseStatusMeta, publishIssues } from '../../utils/teacher'
import CourseInfoForm from './CourseInfoForm'
import { HomeworkEditor, LessonEditor } from './ItemEditors'
import StructurePanel from './StructurePanel'
import TestEditor from './TestEditor'
import './CourseBuilderPage.css'
import './CoursesPage.css'

const tabs = [
  { key: 'structure', label: 'Структура' },
  { key: 'info', label: 'Описание и настройки' },
]

const itemKeyOf = (item) => item?.key ?? (item ? `${item.type}:${item.id}` : null)

export default function CourseBuilderPage() {
  const { courseId } = useParams()
  const numCourseId = /^\d+$/.test(String(courseId ?? '')) ? Number(courseId) : null
  const {
    data,
    loadCourse,
    updateCourse,
    setCourseStatus,
    requestCourseUnblock,
    updateItem,
    deleteItem,
    uploadLessonVideo,
    removeLessonVideo,
    saveTest,
  } = useTeacherData()
  const { categoryItems } = useCatalog()

  const [loadState, setLoadState] = useState({ id: null, error: '' })
  const [tab, setTab] = useState('structure')
  const [selectedKey, setSelectedKey] = useState(null)
  const [issues, setIssues] = useState([])
  const [actionError, setActionError] = useState('')
  const [statusBusy, setStatusBusy] = useState(false)
  const [unblockOpen, setUnblockOpen] = useState(false)
  const [unblockMessage, setUnblockMessage] = useState('')
  const [unblockBusy, setUnblockBusy] = useState(false)
  const [unblockFlash, setUnblockFlash] = useState('')

  useEffect(() => {
    if (!numCourseId) return undefined
    let active = true
    loadCourse(numCourseId)
      .then(() => {
        if (active) setLoadState({ id: numCourseId, error: '' })
      })
      .catch((err) => {
        if (active) setLoadState({ id: numCourseId, error: err?.message ?? 'Курс не найден' })
      })
    return () => {
      active = false
    }
  }, [numCourseId, loadCourse])

  const course = numCourseId ? data.courseDetails?.[numCourseId] ?? null : null
  const summary = numCourseId ? data.courses.find((item) => item.id === numCourseId) ?? null : null
  const loading = Boolean(numCourseId) && !course && loadState.id !== numCourseId

  if (!numCourseId) {
    return (
      <TeacherLayout>
        <PageHeader title="Курс не найден" sub="Возможно, ссылка устарела." />
        <Button kind="dark" to="/teacher/courses">
          К списку курсов
        </Button>
      </TeacherLayout>
    )
  }

  if (loading) {
    return (
      <TeacherLayout>
        <Card>
          <span role="status">Загружаем курс…</span>
        </Card>
      </TeacherLayout>
    )
  }

  if (!course) {
    return (
      <TeacherLayout>
        <PageHeader title="Курс не найден" sub={loadState.error || 'Возможно, ссылка устарела.'} />
        <Button kind="dark" to="/teacher/courses">
          К списку курсов
        </Button>
      </TeacherLayout>
    )
  }

  const blocked = course.status === 'blocked'
  const status = courseStatusMeta[course.status] ?? courseStatusMeta.draft
  const counts = courseCounts(course)
  const students = summary?.studentsCount ?? course.studentsCount ?? 0
  const selected = courseItems(course).find((item) => itemKeyOf(item) === selectedKey) ?? null

  const handlePublish = async () => {
    if (statusBusy) return
    setActionError('')
    const found = publishIssues(course)
    setIssues(found)
    if (found.length > 0) return
    setStatusBusy(true)
    try {
      await setCourseStatus(course.id, 'published')
    } catch (err) {
      if (Array.isArray(err?.fields?.issues) && err.fields.issues.length > 0) {
        setIssues(err.fields.issues)
      } else {
        setActionError(err?.message ?? 'Не удалось опубликовать курс')
      }
    } finally {
      setStatusBusy(false)
    }
  }

  const handleUnpublish = async () => {
    if (statusBusy) return
    setIssues([])
    setActionError('')
    setStatusBusy(true)
    try {
      await setCourseStatus(course.id, 'draft')
    } catch (err) {
      setActionError(err?.message ?? 'Не удалось снять курс с публикации')
    } finally {
      setStatusBusy(false)
    }
  }

  const handleUnblockRequest = async (event) => {
    event.preventDefault()
    if (unblockBusy || course.unblockRequestPending) return
    setUnblockBusy(true)
    setActionError('')
    setUnblockFlash('')
    try {
      await requestCourseUnblock(course.id, unblockMessage.trim())
      setUnblockOpen(false)
      setUnblockMessage('')
      setUnblockFlash('Заявка на разблокировку отправлена администратору.')
    } catch (err) {
      setActionError(err?.message ?? 'Не удалось отправить заявку')
    } finally {
      setUnblockBusy(false)
    }
  }

  const editorProps = selected
    ? {
        item: selected,
        readOnly: blocked,
        onSave: (patch) => updateItem(course.id, selected.type, selected.id, patch),
        onDelete: async () => {
          setActionError('')
          try {
            await deleteItem(course.id, selected.type, selected.id)
            setSelectedKey(null)
          } catch (err) {
            setActionError(err?.message ?? 'Не удалось удалить элемент')
          }
        },
      }
    : null

  let editor = null
  if (selected?.type === 'lesson') {
    editor = (
      <LessonEditor
        key={itemKeyOf(selected)}
        {...editorProps}
        onUploadVideo={(file, durationSeconds) => uploadLessonVideo(course.id, selected.id, file, durationSeconds)}
        onRemoveVideo={() => removeLessonVideo(course.id, selected.id)}
      />
    )
  } else if (selected?.type === 'test') {
    editor = (
      <TestEditor
        key={itemKeyOf(selected)}
        {...editorProps}
        onSave={(values) => saveTest(course.id, selected.id, selected.questions, values)}
      />
    )
  } else if (selected?.type === 'homework') {
    editor = <HomeworkEditor key={itemKeyOf(selected)} {...editorProps} />
  }

  return (
    <TeacherLayout>
      <div className="crumbs">
        <Link to="/teacher/courses">Мои курсы ({data.courses.length})</Link> / {course.title}
      </div>
      <PageHeader
        title={course.title}
        sub={`${pluralize(counts.lessons, 'урок', 'урока', 'уроков')} — ${pluralize(counts.tests, 'тест', 'теста', 'тестов')} — ${pluralize(counts.homework, 'домашнее задание', 'домашних задания', 'домашних заданий')} — ${pluralize(students, 'студент', 'студента', 'студентов')}`}
        right={
          <>
            <Tag tone={status.tone}>{status.label}</Tag>
            {course.status === 'draft' && (
              <Button kind="dark" disabled={statusBusy} onClick={handlePublish}>
                {statusBusy ? 'Публикуем…' : 'Опубликовать'}
              </Button>
            )}
            {course.status === 'published' && (
              <Button kind="secondary" disabled={statusBusy} onClick={handleUnpublish}>
                {statusBusy ? 'Обновляем…' : 'Снять с публикации'}
              </Button>
            )}
          </>
        }
      />

      {blocked && (
        <div className="notice notice--danger" role="status">
          <span className="notice__title">Курс заблокирован администратором</span>
          {course.blockedReason && <span>{course.blockedReason}</span>}
          <span>Редактирование и публикация недоступны, пока блокировка не снята.</span>
          {course.unblockRequestPending ? (
            <span>Заявка на разблокировку уже отправлена — ожидайте решения администратора.</span>
          ) : (
            <div className="builder__unblock">
              {!unblockOpen ? (
                <Button kind="dark" size="sm" onClick={() => setUnblockOpen(true)}>
                  Запросить разблокировку
                </Button>
              ) : (
                <form className="builder__unblock-form" onSubmit={handleUnblockRequest}>
                  <Field
                    label="Комментарий для администратора (необязательно)"
                    multiline
                    rows={2}
                    maxLength={1000}
                    placeholder="Что исправлено или почему стоит снять блокировку"
                    value={unblockMessage}
                    onChange={(event) => setUnblockMessage(event.target.value)}
                  />
                  <div className="builder__unblock-actions">
                    <Button kind="dark" size="sm" type="submit" disabled={unblockBusy}>
                      {unblockBusy ? 'Отправляем…' : 'Отправить заявку'}
                    </Button>
                    <Button
                      kind="secondary"
                      size="sm"
                      type="button"
                      disabled={unblockBusy}
                      onClick={() => {
                        setUnblockOpen(false)
                        setUnblockMessage('')
                      }}
                    >
                      Отмена
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {unblockFlash && (
        <div className="notice notice--ok" role="status">
          {unblockFlash}
        </div>
      )}

      {actionError && (
        <div className="notice notice--danger" role="alert">
          {actionError}
        </div>
      )}

      {issues.length > 0 && (
        <div className="notice notice--danger" role="alert">
          <span className="notice__title">Курс нельзя опубликовать — исправьте замечания:</span>
          <ul>
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {course.status === 'published' && issues.length === 0 && (
        <p className="builder__hint">Курс опубликован и виден студентам в каталоге.</p>
      )}

      <Tabs items={tabs} active={tab} onChange={setTab} label="Разделы курса" />

      {tab === 'structure' ? (
        <div className="builder">
          <div className="builder__col">
            <StructurePanel
              course={course}
              selectedKey={selected ? itemKeyOf(selected) : null}
              onSelect={setSelectedKey}
              onError={setActionError}
              readOnly={blocked}
            />
          </div>
          <div className="builder__col">
            <Card pad={22} className="editor">
              {editor ?? (
                <p className="editor__placeholder">
                  Выберите урок, тест или домашнее задание слева, чтобы изменить его, или добавьте новый элемент в модуль.
                </p>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <Card pad={24} className="create-card builder__info">
          <CourseInfoForm
            key={course.id}
            initial={course}
            categories={categoryItems}
            submitLabel="Сохранить"
            readOnly={blocked}
            onSubmit={(values) =>
              updateCourse(course.id, {
                title: values.title.trim(),
                categoryId: values.categoryId,
                description: values.description.trim(),
              })
            }
          />
        </Card>
      )}
    </TeacherLayout>
  )
}
