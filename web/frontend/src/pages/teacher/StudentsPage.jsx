import { useState } from 'react'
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
import { people } from '../../data/teacherData'
import { EXCELLENT_AVG, LAGGING_AVG, averageScore, avgStatus, formatScore, gradableItems } from '../../utils/teacher'
import './StudentsPage.css'

export default function StudentsPage() {
  const { data, acceptRequest, declineRequest, expelStudent, restoreStudent } = useTeacherData()
  const [courseId, setCourseId] = useState(data.courses[0]?.id ?? '')
  const [search, setSearch] = useState('')
  const [flash, setFlash] = useState('')

  const course = data.courses.find((item) => item.id === courseId)
  const members = (data.enrollments[courseId] ?? []).filter((member) =>
    people[member.studentId].name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const activeCount = (data.enrollments[courseId] ?? []).filter((member) => member.status === 'active').length
  const items = course ? gradableItems(course) : []
  const courseTitle = (id) => data.courses.find((item) => item.id === id)?.title ?? '—'

  const handleAccept = (request) => {
    // TODO: POST /enrollments/:id/approve, когда появится бэкенд
    acceptRequest(request.id)
    setFlash(`Заявка принята: ${people[request.studentId].name} записан(а) на «${courseTitle(request.courseId)}».`)
  }

  const handleDecline = (request) => {
    declineRequest(request.id)
    setFlash(`Заявка отклонена: ${people[request.studentId].name}.`)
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
      {data.requests.length > 0 ? (
        <Card pad={0} className="students__block">
          <ul className="srows" aria-label="Заявки на запись">
            {data.requests.map((request) => {
              const person = people[request.studentId]
              return (
                <li key={request.id} className="srows__item srows__item--request">
                  <div className="who">
                    <Avatar name={person.name} size={36} tone={Number(request.studentId.slice(1))} />
                    <div className="who__text">
                      <div className="who__name">{person.name}</div>
                      <div className="who__sub">{person.email}</div>
                    </div>
                  </div>
                  <div className="srows__course">{courseTitle(request.courseId)}</div>
                  <div className="srows__date">{request.date}</div>
                  <div className="row-actions">
                    <Button kind="dark" size="sm" onClick={() => handleAccept(request)}>
                      Принять
                    </Button>
                    <Button kind="danger" size="sm" onClick={() => handleDecline(request)}>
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
          value={courseId}
          options={data.courses.map((item) => ({ value: item.id, label: item.title }))}
          onChange={(event) => setCourseId(event.target.value)}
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

      {members.length === 0 ? (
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
              const person = people[member.studentId]
              const avg = averageScore(data.grades[courseId]?.[member.studentId], items)
              const status = avgStatus(avg)
              const expelled = member.status === 'expelled'
              const stale = Number(/^(\d+)\s+дн/.exec(member.lastActive)?.[1] ?? 0) >= 14
              return (
                <li
                  key={member.studentId}
                  className={status ? `srows__item srows__item--member srows__item--${status}` : 'srows__item srows__item--member'}
                >
                  <div className="who">
                    <Avatar name={person.name} size={36} tone={Number(member.studentId.slice(1))} />
                    <div className="who__text">
                      <div className="who__name">{person.name}</div>
                      <div className="who__sub">{person.email}</div>
                    </div>
                  </div>
                  <div className="srows__progress">
                    <ProgressBar value={member.progress} label={`Прогресс: ${person.name}`} />
                    <span className="srows__percent">{member.progress}%</span>
                  </div>
                  <div className="srows__avg">
                    <span className="srows__label">Средний балл: </span>
                    {avg === null ? '—' : formatScore(avg)}
                    {status && (
                      <span className="visually-hidden"> {status === 'low' ? '— отстаёт' : '— отличник'}</span>
                    )}
                  </div>
                  <div className={stale ? 'srows__seen srows__seen--stale' : 'srows__seen'}>
                    <span className="srows__label">Был на курсе: </span>
                    {member.lastActive}
                  </div>
                  <div className="row-actions">
                    {expelled ? (
                      <>
                        <Tag tone="truffle">Исключён</Tag>
                        <button type="button" className="tbtn" onClick={() => restoreStudent(courseId, member.studentId)}>
                          Восстановить
                        </button>
                      </>
                    ) : (
                      <ConfirmButton
                        label="Исключить"
                        question="Исключить студента?"
                        confirmLabel="Да, исключить"
                        ariaLabel={`Исключить ${person.name}`}
                        onConfirm={() => expelStudent(courseId, member.studentId)}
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
