import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchTeachers } from '../api/teachers'
import Avatar from '../components/Avatar'
import Button from '../components/Button'
import Card from '../components/Card'
import PageHeader from '../components/PageHeader'
import PageShell from '../components/PageShell'
import TeacherRegisterCta from '../components/TeacherRegisterCta'
import { pluralize } from '../utils/format'
import './TeachersPage.css'

/** Короткие подписи по направлению курса — дополняют bio из API. */
const SUBJECT_NOTES = {
  Программирование: 'Языки, алгоритмы и инженерные практики на реальных задачах.',
  Аналитика: 'Данные, SQL и визуализации без лишней теории.',
  Дизайн: 'Исследования, интерфейсы и визуальная культура продукта.',
  Языки: 'Профессиональный язык для работы в IT и команде.',
  Менеджмент: 'Процессы, команда и доставка продукта в срок.',
  Маркетинг: 'Рост продукта, аудитория и понятная коммуникация.',
}

function teacherNote(teacher) {
  const fromSubject = teacher.subjects?.map((s) => SUBJECT_NOTES[s]).find(Boolean)
  if (fromSubject) return fromSubject
  return teacher.bio
}

/** Публичный каталог преподавателей EduSpace. */
export default function TeachersPage() {
  const [state, setState] = useState({ loaded: false, teachers: [], error: '' })

  const load = useCallback(async () => {
    try {
      const teachers = await fetchTeachers()
      setState({ loaded: true, teachers, error: '' })
    } catch (err) {
      setState((prev) => ({
        loaded: true,
        teachers: prev.teachers,
        error: err instanceof Error ? err.message : 'Не удалось загрузить преподавателей',
      }))
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchTeachers()
      .then((teachers) => {
        if (active) setState({ loaded: true, teachers, error: '' })
      })
      .catch((err) => {
        if (active) {
          setState({
            loaded: true,
            teachers: [],
            error: err instanceof Error ? err.message : 'Не удалось загрузить преподавателей',
          })
        }
      })
    return () => {
      active = false
    }
  }, [])

  const { loaded, teachers, error } = state

  return (
    <PageShell publicChrome>
      <PageHeader
        title="Преподаватели"
        sub="Авторы курсов платформы — практикующие специалисты, которые ведут уроки, проверяют работы и выдают сертификаты"
      />

      <div className="teachers">
        {!loaded ? (
          <Card>
            <span role="status">Загружаем преподавателей…</span>
          </Card>
        ) : error && teachers.length === 0 ? (
          <Card>
            <p>{error}</p>
            <Button kind="secondary" size="sm" onClick={load}>
              Повторить
            </Button>
          </Card>
        ) : teachers.length === 0 ? (
          <Card>
            <p className="teachers__empty">Пока нет опубликованных курсов с преподавателями.</p>
            <Button kind="secondary" size="sm" to="/catalog">
              Перейти в каталог
            </Button>
          </Card>
        ) : (
          <>
            <p className="teachers__count" role="status">
              {pluralize(teachers.length, 'преподаватель', 'преподавателя', 'преподавателей')} с открытыми курсами
            </p>

            <ul className="teachers__list">
              {teachers.map((teacher, index) => (
                <li key={teacher.id} className="teachers__row">
                  <Avatar name={teacher.name} size={64} tone={index} src={teacher.avatarUrl || undefined} />
                  <div className="teachers__body">
                    <h2 className="teachers__name">{teacher.fullName || teacher.name}</h2>
                    <p className="teachers__role">{teacher.title}</p>
                    <p className="teachers__bio">{teacherNote(teacher)}</p>
                    {teacher.subjects?.length > 0 && (
                      <ul className="teachers__subjects">
                        {teacher.subjects.map((subject) => (
                          <li key={subject}>{subject}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="teachers__aside">
                    <span className="teachers__courses">
                      {pluralize(teacher.coursesCount, 'курс', 'курса', 'курсов')}
                    </span>
                    <Link
                      className="teachers__link"
                      to={`/catalog?q=${encodeURIComponent((teacher.fullName || teacher.name).split(' ')[0])}`}
                    >
                      Курсы в каталоге →
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <aside className="teachers__join">
          <div>
            <h2 className="teachers__join-title">Хотите вести курсы на EduSpace?</h2>
            <p className="teachers__join-text">
              Зарегистрируйтесь как преподаватель — после проверки администратором можно публиковать программы.
            </p>
          </div>
          <TeacherRegisterCta kind="dark">Стать преподавателем</TeacherRegisterCta>
        </aside>
      </div>
    </PageShell>
  )
}
