import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Button from '../../components/Button'
import Card from '../../components/Card'
import PageHeader from '../../components/PageHeader'
import Tabs from '../../components/Tabs'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import { useTeacherData } from '../../context/useTeacherData'
import { courseStatusMeta } from '../../data/teacherData'
import { pluralize } from '../../utils/format'
import { courseCounts, courseItems, publishIssues } from '../../utils/teacher'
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

export default function CourseBuilderPage() {
  const { courseId } = useParams()
  const { data, updateCourse, setCourseStatus, updateItem, deleteItem } = useTeacherData()
  const course = data.courses.find((item) => item.id === courseId)

  const [tab, setTab] = useState('structure')
  const [selectedId, setSelectedId] = useState(null)
  const [issues, setIssues] = useState([])

  if (!course) {
    return (
      <TeacherLayout>
        <PageHeader title="Курс не найден" sub="Возможно, ссылка устарела." />
        <Button kind="dark" to="/teacher/courses">
          К списку курсов
        </Button>
      </TeacherLayout>
    )
  }

  const blocked = course.status === 'blocked'
  const status = courseStatusMeta[course.status]
  const counts = courseCounts(course)
  const students = (data.enrollments[course.id] ?? []).filter((m) => m.status === 'active').length
  const selected = courseItems(course).find((item) => item.id === selectedId) ?? null

  const handlePublish = () => {
    const found = publishIssues(course)
    setIssues(found)
    if (found.length === 0) setCourseStatus(course.id, 'published')
  }

  const handleUnpublish = () => {
    setIssues([])
    setCourseStatus(course.id, 'draft')
  }

  const editorProps = {
    item: selected,
    readOnly: blocked,
    onSave: (patch) => updateItem(course.id, selected.id, patch),
    onDelete: () => deleteItem(course.id, selected.id),
  }

  let editor = null
  if (selected?.type === 'lesson') editor = <LessonEditor key={selected.id} {...editorProps} />
  else if (selected?.type === 'test') editor = <TestEditor key={selected.id} {...editorProps} />
  else if (selected?.type === 'homework') editor = <HomeworkEditor key={selected.id} {...editorProps} />

  return (
    <TeacherLayout>
      <div className="crumbs">
        <Link to="/teacher/courses">Мои курсы ({data.courses.length})</Link> / {course.title}
      </div>
      <PageHeader
        title={course.title}
        sub={`${pluralize(counts.lessons, 'урок', 'урока', 'уроков')} · ${pluralize(counts.tests, 'тест', 'теста', 'тестов')} · ${pluralize(counts.homework, 'домашнее задание', 'домашних задания', 'домашних заданий')} · ${pluralize(students, 'студент', 'студента', 'студентов')}`}
        right={
          <>
            <Tag tone={status.tone}>{status.label}</Tag>
            {course.status === 'draft' && (
              <Button kind="dark" onClick={handlePublish}>
                Опубликовать
              </Button>
            )}
            {course.status === 'published' && (
              <Button kind="secondary" onClick={handleUnpublish}>
                Снять с публикации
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
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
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
            submitLabel="Сохранить"
            readOnly={blocked}
            onSubmit={(values) =>
              updateCourse(course.id, {
                title: values.title.trim(),
                category: values.category,
                description: values.description.trim(),
              })
            }
          />
        </Card>
      )}
    </TeacherLayout>
  )
}
