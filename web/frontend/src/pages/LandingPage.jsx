import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCatalog } from '../api/useCatalog'
import Button from '../components/Button'
import CourseCard from '../components/CourseCard'
import EnrollConfirmDialog from '../components/EnrollConfirmDialog'
import Eyebrow from '../components/Eyebrow'
import SectionTitle from '../components/SectionTitle'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import TeacherRegisterCta from '../components/TeacherRegisterCta'
import { useAuth } from '../context/useAuth'
import { categoryTiles, learningSteps, principles, stats } from '../data/courses'
import { catalogCoursePath, enrollDialogFor, resolveEnrollConfirm } from '../utils/enrollDialog'
import './LandingPage.css'

const FEATURED_LIMIT = 4

/** Топ курсов по числу студентов — те же записи, что в каталоге (без захардкоженных id/slug). */
function pickFeaturedCourses(courses, limit = FEATURED_LIMIT) {
  return [...courses]
    .sort((a, b) => (b.students ?? 0) - (a.students ?? 0) || String(a.title).localeCompare(String(b.title), 'ru'))
    .slice(0, limit)
}

export default function LandingPage() {
  const navigate = useNavigate()
  const { user: account, logout } = useAuth()
  const { courses, loading: catalogLoading, error: catalogError, reload } = useCatalog()
  const featuredCourses = useMemo(() => pickFeaturedCourses(courses), [courses])
  const [enrollCourse, setEnrollCourse] = useState(null)
  const [busy, setBusy] = useState(false)

  const openEnrollDialog = (event, course) => {
    event.preventDefault()
    event.stopPropagation()
    setEnrollCourse(course)
  }

  const closeEnrollDialog = () => {
    if (busy) return
    setEnrollCourse(null)
  }

  const confirmEnroll = async () => {
    if (!enrollCourse || busy) return
    const { mode } = enrollDialogFor(account, enrollCourse.title)
    setBusy(true)
    try {
      // студент с лендинга — сначала страница курса (onEnroll не передаём)
      await resolveEnrollConfirm({ mode, course: enrollCourse, navigate, logout })
      setEnrollCourse(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SiteHeader />

      <main className="landing">
        {/* Hero */}
        <section className="landing__hero">
          <div>
            <Eyebrow>240 курсов — 86 преподавателей</Eyebrow>
            <h1 className="landing__title">
              Учитесь по программе,
              <br />а не урывками
            </h1>
            <p className="landing__lead">
              Уроки по порядку, тесты после каждого модуля и домашние задания, которые проверяет
              живой преподаватель. В конце курса выдаём сертификат.
            </p>
            <div className="landing__cta">
              <Button to="/catalog">Выбрать курс</Button>
              <TeacherRegisterCta kind="secondary">Я преподаватель</TeacherRegisterCta>
            </div>
          </div>

          <div className="landing__tiles">
            {categoryTiles.map((tile) => (
              <Link to="/catalog" key={tile.title} className={`tile tile--${tile.tone}`}>
                <span className="tile__count">◐ {tile.count}</span>
                <span className="tile__name">{tile.title}</span>
                <span className="tile__more">Смотреть →</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Статистика */}
        <section className="landing__stats" aria-label="Платформа в цифрах">
          {stats.map((item) => (
            <div className="stat" key={item.label}>
              <div className="stat__value">{item.value}</div>
              <div className="stat__label">{item.label}</div>
            </div>
          ))}
        </section>

        {/* Популярные курсы — из API каталога, чтобы ссылки совпадали с БД на хостинге */}
        <section className="landing__section landing__section--courses">
          <SectionTitle
            right={
              <Button kind="ghost" to="/catalog">
                Весь каталог →
              </Button>
            }
          >
            Популярные курсы
          </SectionTitle>
          {catalogError && featuredCourses.length === 0 ? (
            <div className="landing__courses-status">
              <p>Не удалось загрузить курсы. {catalogError}</p>
              <Button kind="secondary" size="sm" onClick={reload}>
                Повторить
              </Button>
            </div>
          ) : catalogLoading && featuredCourses.length === 0 ? (
            <div className="landing__courses-status" role="status">
              Загружаем курсы…
            </div>
          ) : featuredCourses.length === 0 ? (
            <div className="landing__courses-status">
              <p>Пока нет опубликованных курсов.</p>
              <Button kind="secondary" size="sm" to="/catalog">
                Открыть каталог
              </Button>
            </div>
          ) : (
            <div className="landing__courses">
              {featuredCourses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  to={catalogCoursePath(course)}
                  footer={
                    <div className="landing__course-footer">
                      <Eyebrow>{course.students} студентов</Eyebrow>
                      <Button kind="secondary" size="sm" onClick={(event) => openEnrollDialog(event, course)}>
                        Записаться
                      </Button>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </section>

        {/* Как устроено обучение */}
        <section className="landing__section landing__how">
          <div>
            <SectionTitle>Как устроено обучение</SectionTitle>
            <p className="landing__how-text">
              От заявки до сертификата четыре шага. Каждый открывается после предыдущего.
            </p>
          </div>
          <ol className="steps">
            {learningSteps.map((step, index) => (
              <li className="step" key={step.title}>
                <span className="step__num">{index + 1}</span>
                <div className="step__title">{step.title}</div>
                <div className="step__text">{step.text}</div>
              </li>
            ))}
          </ol>
        </section>

        {/* Принципы */}
        <section id="principles" className="landing__section landing__principles">
          <SectionTitle>Принципы платформы</SectionTitle>
          <div className="principles">
            {principles.map((item, index) => (
              <div className="principle" key={item.title}>
                <div className="principle__head">{index + 1}</div>
                <h3 className="principle__title">{item.title}</h3>
                <p className="principle__text">{item.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />

      <EnrollConfirmDialog
        course={enrollCourse}
        account={account}
        busy={busy}
        onCancel={closeEnrollDialog}
        onConfirm={confirmEnroll}
      />
    </>
  )
}
