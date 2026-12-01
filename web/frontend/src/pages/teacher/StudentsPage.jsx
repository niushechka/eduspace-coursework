import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import * as teacherApi from '../../api/teacher'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Eyebrow from '../../components/Eyebrow'
import Field from '../../components/Field'
import PageHeader from '../../components/PageHeader'
import ProgressBar from '../../components/ProgressBar'
import SectionTitle from '../../components/SectionTitle'
import Select from '../../components/Select'
import Tag from '../../components/Tag'
import TeacherLayout from '../../components/TeacherLayout'
import ConfirmButton from '../../components/teacher/ConfirmButton'
import { useTeacherData } from '../../context/useTeacherData'
import { EXCELLENT_AVG, LAGGING_AVG, formatScore } from '../../utils/teacher'
import './StudentsPage.css'

function formatRelativeDays(iso) {
  if (!iso) return { text: '—', stale: false }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return { text: '—', stale: false }
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.max(0, Math.round((dayStart(new Date()) - dayStart(date)) / 86_400_000))
  if (diffDays === 0) return { text: 'сегодня', stale: false }
  if (diffDays === 1) return { text: 'вчера', stale: false }
  const text = `${diffDays} дн. назад`
  return { text, stale: diffDays >= 14 }
}

function formatShortDate(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace(/\.$/, '')
}

export default function StudentsPage() {
  const {
    data,
    loading: teacherLoading,
    loadCourseStudents,
    acceptRequest,
    declineRequest,
    expelStudent,
    restoreStudent,
  } = useTeacherData()

  const [pickedCourseId, setPickedCourseId] = useState('')
  const [search, setSearch] = useState('')
  const [flash, setFlash] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [violState, setViolState] = useState({ courseId: null, byStudent: {} })

  const activeCourseId = pickedCourseId
    ? Number(pickedCourseId)
    : data.courses[0]?.id ?? null

  useEffect(() => {
    if (!activeCourseId) return undefined
    let active = true
    loadCourseStudents(activeCourseId).catch(() => {})
    teacherApi
      .getViolations({ course: activeCourseId })
      .then((items) => {
        if (!active) return
        const byStudent = {}
        for (const item of items) {
          byStudent[item.studentId] = (byStudent[item.studentId] ?? 0) + 1
        }
        setViolState({ courseId: activeCourseId, byStudent })
      })
      .catch(() => {
        if (active) setViolState({ courseId: activeCourseId, byStudent: {} })
      })
    return () => {
      active = false
    }
  }, [activeCourseId, loadCourseStudents])

  const courseStudentsData = activeCourseId ? data.courseStudents?.[activeCourseId] : null
  const allMembers = courseStudentsData?.items ?? []
  const membersLoading = Boolean(activeCourseId) && !courseStudentsData
  const members = allMembers.filter((member) =>
    member.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const activeCount = allMembers.filter((member) => member.status === 'active').length
  const violationsMap = violState.courseId === activeCourseId ? violState.byStudent : {}

  const handleAccept = async (request) => {
    if (busyId) return
    setErrorMsg('')
    setBusyId(`req-${request.id}`)
    try {
      await acceptRequest(request.id, request.courseId)
      setFlash(`Заявка принята: ${request.name} записан(а) на «${request.courseTitle}».`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось принять заявку')
    } finally {
      setBusyId(null)
    }
  }

  const handleDecline = async (request) => {
    if (busyId) return
    setErrorMsg('')
    setBusyId(`req-${request.id}`)
    try {
      await declineRequest(request.id)
      setFlash(`Заявка отклонена: ${request.name}.`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отклонить заявку')
    } finally {
      setBusyId(null)
    }
  }

  const handleExpel = async (member) => {
    if (busyId) return
    setErrorMsg('')
    setBusyId(`mem-${member.enrollmentId}`)
    try {
      await expelStudent(activeCourseId, member.enrollmentId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось исключить студента')
    } finally {
      setBusyId(null)
    }
  }

  const handleRestore = async (member) => {
    if (busyId) return
    setErrorMsg('')
    setBusyId(`mem-${member.enrollmentId}`)
    try {
      await restoreStudent(activeCourseId, member.enrollmentId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось восстановить студента')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <TeacherLayout>
      <PageHeader title="Студенты и заявки" />

      <SectionTitle right={<Eyebrow>{data.requests.length} новых</Eyebrow>}>Заявки на запись</SectionTitle>
      {flash && (
        <p className="students__flash" role="status">
          {flash}
        </p>
      )}
      {errorMsg && (
        <p className="notice notice--danger" role="alert">
          {errorMsg}
        </p>
      )}
      {data.requests.length > 0 ? (
        <Card pad={0} className="students__block">
          <ul className="srows" aria-label="Заявки на запись">
            {data.requests.map((request) => {
              const busy = busyId === `req-${request.id}`
              return (
                <li key={request.id} className="srows__item srows__item--request">
                  <div className="who">
                    <Avatar name={request.name} size={36} tone={request.studentId} />
                    <div className="who__text">
                      <div className="who__name">{request.name}</div>
                      <div className="who__sub">{request.email}</div>
                    </div>
                  </div>
                  <div className="srows__course">{request.courseTitle}</div>
                  <div className="srows__date">{formatShortDate(request.createdAt)}</div>
                  <div className="row-actions">
                    <Button kind="dark" size="sm" disabled={busy} onClick={() => handleAccept(request)}>
                      Принять
                    </Button>
                    <Button kind="danger" size="sm" disabled={busy} onClick={() => handleDecline(request)}>
                      Отклонить
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      ) : (
        <Card className="students__block students__empty">Новых заявок нет.</Card>
      )}

      <SectionTitle right={<Eyebrow>{activeCount} активных</Eyebrow>}>
        Студенты курса
      </SectionTitle>
      <div className="students__toolbar">
        <Select
          className="students__course"
          label="Курс"
          value={activeCourseId ? String(activeCourseId) : ''}
          options={
            data.courses.length > 0
              ? data.courses.map((item) => ({ value: String(item.id), label: item.title }))
              : [{ value: '', label: teacherLoading ? 'Загрузка…' : 'Нет курсов' }]
          }
          onChange={(event) => setPickedCourseId(event.target.value)}
        />
        <Field
          className="students__search"
          label="Поиск"
          type="search"
          placeholder="Найти студента"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {membersLoading ? (
        <Card className="students__empty">
          <span role="status">Загружаем список студентов…</span>
        </Card>
      ) : members.length === 0 ? (
        <Card className="students__empty">
          {search ? 'Никого не нашлось.' : 'На этом курсе пока нет студентов.'}
        </Card>
      ) : (
        <Card pad={0}>
          <div className="srows__head" aria-hidden="true">
            <span>Студент</span>
            <span>Прогресс</span>
            <span>Средний балл</span>
            <span>Был на курсе</span>
            <span />
          </div>
          <ul className="srows" aria-label="Студенты курса">
            {members.map((member) => {
              const status = member.avgStatus
              const expelled = member.status === 'expelled'
              const violationsCount = violationsMap[member.studentId] ?? 0
              const last = formatRelativeDays(member.lastActiveAt)
              const busy = busyId === `mem-${member.enrollmentId}`
              return (
                <li
                  key={member.studentId}
                  className={status ? `srows__item srows__item--member srows__item--${status}` : 'srows__item srows__item--member'}
                >
                  <div className="who">
                    <Avatar name={member.name} size={36} tone={member.studentId} />
                    <div className="who__text">
                      <div className="who__name">
                        <Link className="person-link" to={`/teacher/students/${member.studentId}?course=${activeCourseId}`}>
                          {member.name}
                        </Link>
                        {violationsCount > 0 && (
                          <span
                            className="who__viol"
                            title={`Нарушения на тестах: ${violationsCount}`}
                            aria-label={`Нарушения на тестах: ${violationsCount}`}
                            role="img"
                          >
                            !
                          </span>
                        )}
                      </div>
                      <div className="who__sub">{member.email}</div>
                    </div>
                  </div>
                  <div className="srows__progress">
                    <ProgressBar value={member.progress} label={`Прогресс: ${member.name}`} />
                    <span className="srows__percent">{member.progress}%</span>
                  </div>
                  <div className="srows__avg">
                    <span className="srows__label">Средний балл: </span>
                    {member.avg === null ? '—' : formatScore(member.avg)}
                    {status && (
                      <span className="visually-hidden"> {status === 'low' ? '— отстаёт' : '— отличник'}</span>
                    )}
                  </div>
                  <div className={last.stale ? 'srows__seen srows__seen--stale' : 'srows__seen'}>
                    <span className="srows__label">Был на курсе: </span>
                    {last.text}
                  </div>
                  <div className="row-actions">
                    {expelled ? (
                      <>
                        <Tag tone="truffle">Исключён</Tag>
                        <button
                          type="button"
                          className="tbtn"
                          disabled={busy}
                          onClick={() => handleRestore(member)}
                        >
                          Восстановить
                        </button>
                      </>
                    ) : (
                      <ConfirmButton
                        label="Исключить"
                        question="Исключить студента?"
                        confirmLabel="Да, исключить"
                        ariaLabel={`Исключить ${member.name}`}
                        onConfirm={() => handleExpel(member)}
                      />
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="srows__legend">
            <span>
              <i className="srows__dot srows__dot--low" />
              Отстаёт — средний балл ниже {LAGGING_AVG}
            </span>
            <span>
              <i className="srows__dot srows__dot--top" />
              Отличник — средний балл от {EXCELLENT_AVG}
            </span>
          </div>
        </Card>
      )}
    </TeacherLayout>
  )
}
