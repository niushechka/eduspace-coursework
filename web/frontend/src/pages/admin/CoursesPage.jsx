import { useState } from 'react'
import AdminLayout from '../../components/AdminLayout'
import Button from '../../components/Button'
import Card from '../../components/Card'
import CourseCover from '../../components/CourseCover'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tag from '../../components/Tag'
import ConfirmAction from '../../components/admin/ConfirmAction'
import ReasonForm from '../../components/admin/ReasonForm'
import { useAdminData } from '../../context/useAdminData'
import { courseStatus } from '../../utils/admin'
import { plural, pluralize } from '../../utils/format'
import './CoursesPage.css'

const statusMeta = {
  published: { label: 'Опубликован', tone: 'blue' },
  draft: { label: 'Черновик', tone: 'neutral' },
  blocked: { label: 'Заблокирован', tone: 'truffle' },
}

const statusFilter = [
  { value: 'all', label: 'Любой статус' },
  { value: 'published', label: 'Опубликованные' },
  { value: 'draft', label: 'Черновики' },
  { value: 'blocked', label: 'Заблокированные' },
  { value: 'complaints', label: 'Есть жалобы' },
]

const countLessons = (course) => (course.modules ?? []).reduce((sum, module) => sum + (module.lessons ?? []).length, 0)
const countBlocked = (course) =>
  (course.modules ?? []).reduce(
    (sum, module) => sum + (module.lessons ?? []).filter((lesson) => lesson.isBlocked).length,
    0,
  )

/** Структура курса: модули и уроки с отдельной блокировкой. */
function CourseStructure({ course, busy, onBlockLesson, onUnblockLesson }) {
  const [reasonFor, setReasonFor] = useState(null)
  const modules = course.modules ?? []
  const offsets = modules.map((_, index) =>
    modules.slice(0, index).reduce((sum, module) => sum + (module.lessons ?? []).length, 0),
  )

  return (
    <div className="crs__structure">
      {modules.map((module, moduleIndex) => (
        <section key={module.id ?? 'loose'} className="crs__module" aria-label={module.title}>
          <header className="crs__module-head">
            <h3 className="crs__module-title">{module.title}</h3>
            <span className="crs__module-meta">
              {pluralize((module.lessons ?? []).length, 'урок', 'урока', 'уроков')}
              {module.tests > 0 && ` · ${pluralize(module.tests, 'тест', 'теста', 'тестов')}`}
              {module.homework > 0 && ` · ${pluralize(module.homework, 'ДЗ', 'ДЗ', 'ДЗ')}`}
            </span>
          </header>
          <ul className="crs__lessons">
            {(module.lessons ?? []).map((lesson, lessonIndex) => {
              const number = offsets[moduleIndex] + lessonIndex + 1
              const asking = reasonFor === lesson.id
              return (
                <li key={lesson.id} className="crs__lesson">
                  <div className="crs__lesson-row">
                    <span className="crs__num">{String(number).padStart(2, '0')}</span>
                    <span className={lesson.isBlocked ? 'crs__lesson-title crs__lesson-title--off' : 'crs__lesson-title'}>
                      {lesson.title}
                    </span>
                    {lesson.isBlocked && <Tag tone="truffle">Скрыт от студентов</Tag>}
                    <span className="crs__lesson-action">
                      {lesson.isBlocked ? (
                        <ConfirmAction
                          label="Разблокировать"
                          question="Разблокировать урок?"
                          kind="ghost"
                          disabled={busy}
                          ariaLabel={`Разблокировать урок «${lesson.title}»`}
                          onConfirm={() => onUnblockLesson(course, lesson)}
                        />
                      ) : (
                        <Button
                          kind="ghost"
                          size="sm"
                          disabled={busy}
                          aria-label={`Заблокировать урок «${lesson.title}»`}
                          aria-expanded={asking}
                          onClick={() => setReasonFor(asking ? null : lesson.id)}
                        >
                          Заблокировать
                        </Button>
                      )}
                    </span>
                  </div>
                  {lesson.isBlocked && lesson.reason && <div className="crs__reason">Причина: {lesson.reason}</div>}
                  {asking && (
                    <div className="crs__reason-form">
                      <ReasonForm
                        title="Причина блокировки урока"
                        submitLabel="Заблокировать урок"
                        onCancel={() => setReasonFor(null)}
                        onSubmit={async (reason) => {
                          await onBlockLesson(course, lesson, reason)
                          setReasonFor(null)
                        }}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default function CoursesPage() {
  const {
    courses,
    categories,
    loading,
    error,
    reloadCourses,
    setCourseBlocked,
    setLessonBlocked,
  } = useAdminData()
  const [categoryId, setCategoryId] = useState('all')
  const [teacherId, setTeacherId] = useState('all')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [blockingId, setBlockingId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(null)

  const teacherMap = new Map()
  for (const c of courses) {
    if (c.teacherId && !teacherMap.has(String(c.teacherId))) {
      teacherMap.set(String(c.teacherId), c.teacherName || c.teacher?.name || '—')
    }
  }
  const teachers = [...teacherMap.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'))

  const needle = search.trim().toLowerCase()
  const visible = courses.filter((item) => {
    const state = courseStatus(item)
    return (
      (categoryId === 'all' || String(item.categoryId) === String(categoryId)) &&
      (teacherId === 'all' || String(item.teacherId) === String(teacherId)) &&
      (status === 'all' || (status === 'complaints' ? item.complaints > 0 : state === status)) &&
      (!needle || item.title.toLowerCase().includes(needle))
    )
  })

  const blockedCount = courses.filter((item) => item.isBlocked).length

  const say = (text, isError = false) => setFlash({ text, error: isError })

  const handleBlockCourse = async (course, reason) => {
    if (busy) return
    setBusy(true)
    try {
      await setCourseBlocked(course.id, true, reason)
      setBlockingId(null)
      say(`Курс «${course.title}» заблокирован: студентам и в каталоге он не виден.`)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось заблокировать курс', true)
    } finally {
      setBusy(false)
    }
  }

  const handleUnblockCourse = async (course) => {
    if (busy) return
    setBusy(true)
    try {
      await setCourseBlocked(course.id, false)
      say(`Курс «${course.title}» разблокирован.`)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось разблокировать курс', true)
    } finally {
      setBusy(false)
    }
  }

  const handleBlockLesson = async (course, lesson, reason) => {
    if (busy) return
    setBusy(true)
    try {
      await setLessonBlocked(course.id, lesson.id, true, reason)
      say(`Урок «${lesson.title}» заблокирован.`)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось заблокировать урок', true)
    } finally {
      setBusy(false)
    }
  }

  const handleUnblockLesson = async (course, lesson) => {
    if (busy) return
    setBusy(true)
    try {
      await setLessonBlocked(course.id, lesson.id, false)
      say(`Урок «${lesson.title}» разблокирован.`)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось разблокировать урок', true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Курсы и уроки"
        sub={`Модерация: блокировка и разблокировка курсов и отдельных уроков. Заблокировано курсов: ${blockedCount}.`}
      />

      <div className="admin-toolbar">
        <Field
          label="Поиск"
          type="search"
          placeholder="Название курса"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Select
          label="Категория"
          value={categoryId}
          options={[{ value: 'all', label: 'Все категории' }, ...categories.map((item) => ({ value: String(item.id), label: item.name }))]}
          onChange={(event) => setCategoryId(event.target.value)}
        />
        <Select
          label="Преподаватель"
          value={teacherId}
          options={[{ value: 'all', label: 'Все преподаватели' }, ...teachers]}
          onChange={(event) => setTeacherId(event.target.value)}
        />
        <Select label="Статус" value={status} options={statusFilter} onChange={(event) => setStatus(event.target.value)} />
      </div>

      <SectionTitle right={<Eyebrow>{visible.length} из {courses.length}</Eyebrow>}>Курсы платформы</SectionTitle>

      {flash && (
        <p className={flash.error ? 'admin-flash admin-flash--error' : 'admin-flash'} role={flash.error ? 'alert' : 'status'}>
          {flash.text}
        </p>
      )}

      {error && courses.length === 0 ? (
        <Card className="admin-empty" role="alert">
          Не удалось загрузить курсы: {error}{' '}
          <Button kind="secondary" size="sm" onClick={reloadCourses}>
            Повторить
          </Button>
        </Card>
      ) : loading && courses.length === 0 ? (
        <Card className="admin-empty" role="status">
          Загружаем курсы…
        </Card>
      ) : visible.length === 0 ? (
        <Card className="admin-empty">По выбранным фильтрам курсов нет.</Card>
      ) : (
        <ul className="crs" aria-label="Курсы платформы">
          {visible.map((course) => {
            const state = courseStatus(course)
            const open = openId === course.id
            const blocking = blockingId === course.id
            const total = countLessons(course)
            const hidden = countBlocked(course)
            return (
              <li key={course.id} className={course.isBlocked ? 'crs__item crs__item--blocked' : 'crs__item'}>
                <div className="crs__row">
                  <div className="crs__cover">
                    <CourseCover variant={course.cover} height={48} radius={5} />
                  </div>
                  <div className="crs__main">
                    <div className="crs__title">{course.title}</div>
                    <div className="crs__teacher">{course.teacherName || '—'}</div>
                  </div>
                  <div className="crs__category">{course.categoryName || '—'}</div>
                  <div className="crs__counts">
                    <span>
                      {pluralize(total, 'урок', 'урока', 'уроков')}
                      {hidden > 0 && <span className="crs__hidden"> ({hidden} скрыто)</span>}
                    </span>
                    <span className="crs__students">
                      {(course.students ?? 0).toLocaleString('ru-RU')} {plural(course.students ?? 0, 'студент', 'студента', 'студентов')}
                    </span>
                  </div>
                  <div className="crs__status">
                    <Tag tone={statusMeta[state].tone}>{statusMeta[state].label}</Tag>
                  </div>
                  <div className="crs__actions">
                    <Button
                      kind="ghost"
                      size="sm"
                      aria-expanded={open}
                      aria-label={`${open ? 'Скрыть' : 'Показать'} структуру курса «${course.title}»`}
                      onClick={() => setOpenId(open ? null : course.id)}
                    >
                      {open ? 'Скрыть уроки' : 'Уроки'}
                    </Button>
                    {course.isBlocked ? (
                      <ConfirmAction
                        label="Разблокировать"
                        question="Разблокировать курс?"
                        kind="secondary"
                        disabled={busy}
                        ariaLabel={`Разблокировать курс «${course.title}»`}
                        onConfirm={() => handleUnblockCourse(course)}
                      />
                    ) : (
                      <Button
                        kind="danger"
                        size="sm"
                        disabled={busy}
                        aria-expanded={blocking}
                        aria-label={`Заблокировать курс «${course.title}»`}
                        onClick={() => setBlockingId(blocking ? null : course.id)}
                      >
                        Заблокировать
                      </Button>
                    )}
                  </div>
                </div>

                {course.isBlocked && course.reason && <div className="crs__note">Причина блокировки: {course.reason}</div>}
                {!course.isBlocked && course.complaintNote && <div className="crs__note">{course.complaintNote}</div>}

                {blocking && (
                  <div className="crs__panel">
                    <ReasonForm
                      title="Причина блокировки курса"
                      submitLabel="Заблокировать курс"
                      onCancel={() => setBlockingId(null)}
                      onSubmit={(reason) => handleBlockCourse(course, reason)}
                    />
                  </div>
                )}

                {open && (
                  <div className="crs__panel crs__panel--structure">
                    <CourseStructure
                      course={course}
                      busy={busy}
                      onBlockLesson={handleBlockLesson}
                      onUnblockLesson={handleUnblockLesson}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </AdminLayout>
  )
}
