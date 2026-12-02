import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import Button from '../../components/Button'
import Card from '../../components/Card'
import ConfirmDialog from '../../components/ConfirmDialog'
import CourseCover from '../../components/CourseCover'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tag from '../../components/Tag'
import AdminFlash from '../../components/admin/AdminFlash'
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
  { value: 'unblock', label: 'Заявки на разблокировку' },
  { value: 'complaints', label: 'Есть жалобы' },
]

const countLessons = (course) => (course.modules ?? []).reduce((sum, module) => sum + (module.lessons ?? []).length, 0)
const countBlocked = (course) =>
  (course.modules ?? []).reduce(
    (sum, module) => sum + (module.lessons ?? []).filter((lesson) => lesson.isBlocked).length,
    0,
  )

/** Селект категории в строке списка курсов. */
function CourseCategorySelect({ course, options, value, disabled, onChange }) {
  if (options.length === 0) return course.categoryName || '—'
  const selectOptions =
    value === ''
      ? [{ value: '', label: 'Выберите категорию' }, ...options]
      : options.some((item) => item.value === value)
        ? options
        : [{ value, label: course.categoryName || '—' }, ...options]
  return (
    <Select
      className="crs__category-select"
      aria-label={`Категория курса «${course.title}»`}
      value={value}
      options={selectOptions}
      disabled={disabled}
      onChange={onChange}
    />
  )
}

/** Структура курса: модули и уроки с отдельной блокировкой. */
function CourseStructure({ course, busy, onBlockLesson, onRequestUnblockLesson }) {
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
              {module.tests > 0 && ` — ${pluralize(module.tests, 'тест', 'теста', 'тестов')}`}
              {module.homework > 0 && ` — ${pluralize(module.homework, 'ДЗ', 'ДЗ', 'ДЗ')}`}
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
                        <Button
                          kind="ghost"
                          size="sm"
                          disabled={busy}
                          aria-label={`Разблокировать урок «${lesson.title}»`}
                          onClick={() => onRequestUnblockLesson(course, lesson)}
                        >
                          Разблокировать
                        </Button>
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
    pendingUnblockRequests,
    loading,
    error,
    reloadCourses,
    updateCourse,
    setCourseBlocked,
    resolveUnblockRequest,
    setLessonBlocked,
  } = useAdminData()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') ?? ''
  const setSearch = (value) => {
    setSearchParams(value ? { q: value } : {}, { replace: true })
  }
  const [categoryId, setCategoryId] = useState('all')
  const [teacherId, setTeacherId] = useState('all')
  const [status, setStatus] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [blockingId, setBlockingId] = useState(null)
  const [categoryBusyId, setCategoryBusyId] = useState(null)
  const [pendingCategoryById, setPendingCategoryById] = useState({})
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(null)
  const [approveTarget, setApproveTarget] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectNote, setRejectNote] = useState('')
  const [unblockTarget, setUnblockTarget] = useState(null)
  const [lessonUnblockTarget, setLessonUnblockTarget] = useState(null)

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
      (status === 'all' ||
        (status === 'complaints'
          ? item.complaints > 0
          : status === 'unblock'
            ? item.unblockRequestPending
            : state === status)) &&
      (!needle || item.title.toLowerCase().includes(needle))
    )
  })

  const blockedCount = courses.filter((item) => item.isBlocked).length

  const say = (text, isError = false) => setFlash({ text, error: isError })

  const categoryOptions = categories.map((item) => ({ value: String(item.id), label: item.name }))

  const handleCategoryChange = async (course, nextCategoryId) => {
    if (busy || categoryBusyId || !nextCategoryId || String(nextCategoryId) === String(course.categoryId)) return
    const nextName = categories.find((item) => String(item.id) === String(nextCategoryId))?.name
    setCategoryBusyId(course.id)
    setPendingCategoryById((prev) => ({ ...prev, [course.id]: nextCategoryId }))
    try {
      await updateCourse(course.id, { categoryId: Number(nextCategoryId) })
      say(
        nextName
          ? `Категория курса «${course.title}» изменена на «${nextName}».`
          : `Категория курса «${course.title}» обновлена.`,
      )
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось сменить категорию', true)
    } finally {
      setPendingCategoryById((prev) => {
        const next = { ...prev }
        delete next[course.id]
        return next
      })
      setCategoryBusyId(null)
    }
  }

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

  const confirmApproveUnblock = async () => {
    if (!approveTarget || busy) return
    setBusy(true)
    try {
      await resolveUnblockRequest(approveTarget.id, { action: 'approve' })
      say(`Курс «${approveTarget.title}» разблокирован.`)
      setApproveTarget(null)
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось разблокировать курс', true)
    } finally {
      setBusy(false)
    }
  }

  const confirmRejectUnblock = async () => {
    if (!rejectTarget || busy) return
    setBusy(true)
    try {
      await resolveUnblockRequest(rejectTarget.id, { action: 'reject', note: rejectNote.trim() })
      say(`Заявка на разблокировку курса «${rejectTarget.title}» отклонена.`)
      setRejectTarget(null)
      setRejectNote('')
    } catch (err) {
      say(err instanceof Error ? err.message : 'Не удалось отклонить заявку', true)
    } finally {
      setBusy(false)
    }
  }

  const confirmUnblockCourse = async () => {
    if (!unblockTarget || busy) return
    setBusy(true)
    try {
      await setCourseBlocked(unblockTarget.id, false)
      say(`Курс «${unblockTarget.title}» разблокирован.`)
      setUnblockTarget(null)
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

  const confirmUnblockLesson = async () => {
    if (!lessonUnblockTarget || busy) return
    const { course, lesson } = lessonUnblockTarget
    setBusy(true)
    try {
      await setLessonBlocked(course.id, lesson.id, false)
      say(`Урок «${lesson.title}» разблокирован.`)
      setLessonUnblockTarget(null)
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
        sub={`Модерация: блокировка и разблокировка курсов и отдельных уроков. Заблокировано курсов: ${blockedCount}. Заявок на разблокировку: ${pendingUnblockRequests ?? 0}.`}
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

      <AdminFlash flash={flash} />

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
                    <CourseCover variant={course.cover} height={48} radius={0} />
                  </div>
                  <div className="crs__main">
                    <div className="crs__title">{course.title}</div>
                    <div className="crs__teacher">{course.teacherName || '—'}</div>
                  </div>
                  <div className="crs__category">
                    <CourseCategorySelect
                      course={course}
                      options={categoryOptions}
                      value={
                        pendingCategoryById[course.id] ??
                        (course.categoryId != null ? String(course.categoryId) : '')
                      }
                      disabled={busy || categoryBusyId === course.id}
                      onChange={(event) => handleCategoryChange(course, event.target.value)}
                    />
                  </div>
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
                    {course.unblockRequestPending && <Tag tone="blue">Заявка на разблокировку</Tag>}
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
                      course.unblockRequestPending ? null : (
                        <Button
                          kind="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`Разблокировать курс «${course.title}»`}
                          onClick={() => setUnblockTarget(course)}
                        >
                          Разблокировать
                        </Button>
                      )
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
                {course.unblockRequestPending && (
                  <div className="crs__request">
                    <div className="crs__note crs__note--request">
                      Заявка преподавателя
                      {course.unblockRequest?.message ? `: ${course.unblockRequest.message}` : ' без комментария'}
                    </div>
                    <div className="crs__request-actions">
                      <Button
                        kind="dark"
                        size="sm"
                        disabled={busy}
                        aria-label={`Одобрить заявку на разблокировку курса «${course.title}»`}
                        onClick={() => setApproveTarget(course)}
                      >
                        Одобрить
                      </Button>
                      <Button
                        kind="danger"
                        size="sm"
                        disabled={busy}
                        aria-label={`Отклонить заявку на разблокировку курса «${course.title}»`}
                        onClick={() => {
                          setRejectNote('')
                          setRejectTarget(course)
                        }}
                      >
                        Отклонить
                      </Button>
                    </div>
                  </div>
                )}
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
                      onRequestUnblockLesson={(c, lesson) => setLessonUnblockTarget({ course: c, lesson })}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {approveTarget && (
        <ConfirmDialog
          title="Одобрить заявку?"
          message={`Одобрить заявку и разблокировать курс «${approveTarget.title}»?`}
          cancelLabel="Отмена"
          confirmLabel="Одобрить"
          confirmKind="dark"
          busy={busy}
          busyLabel="Одобряем…"
          onCancel={() => {
            if (!busy) setApproveTarget(null)
          }}
          onConfirm={confirmApproveUnblock}
        />
      )}

      {rejectTarget && (
        <ConfirmDialog
          title="Отклонить заявку?"
          message={`Отклонить заявку на разблокировку курса «${rejectTarget.title}»? Курс останется заблокированным.`}
          cancelLabel="Отмена"
          confirmLabel="Отклонить"
          confirmKind="danger"
          busy={busy}
          busyLabel="Отклоняем…"
          onCancel={() => {
            if (!busy) {
              setRejectTarget(null)
              setRejectNote('')
            }
          }}
          onConfirm={confirmRejectUnblock}
        >
          <Field
            label="Комментарий преподавателю (необязательно)"
            multiline
            rows={2}
            maxLength={1000}
            placeholder="Кратко укажите, что нужно исправить"
            value={rejectNote}
            disabled={busy}
            onChange={(event) => setRejectNote(event.target.value)}
          />
        </ConfirmDialog>
      )}

      {unblockTarget && (
        <ConfirmDialog
          title="Разблокировать курс?"
          message={`Разблокировать курс «${unblockTarget.title}»?`}
          cancelLabel="Отмена"
          confirmLabel="Разблокировать"
          confirmKind="dark"
          busy={busy}
          busyLabel="Разблокируем…"
          onCancel={() => {
            if (!busy) setUnblockTarget(null)
          }}
          onConfirm={confirmUnblockCourse}
        />
      )}

      {lessonUnblockTarget && (
        <ConfirmDialog
          title="Разблокировать урок?"
          message={`Разблокировать урок «${lessonUnblockTarget.lesson.title}»?`}
          cancelLabel="Отмена"
          confirmLabel="Разблокировать"
          confirmKind="dark"
          busy={busy}
          busyLabel="Разблокируем…"
          onCancel={() => {
            if (!busy) setLessonUnblockTarget(null)
          }}
          onConfirm={confirmUnblockLesson}
        />
      )}
    </AdminLayout>
  )
}
