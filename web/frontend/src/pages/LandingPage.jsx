import { Link } from 'react-router-dom'
import Button from '../components/Button'
import CourseCard from '../components/CourseCard'
import Eyebrow from '../components/Eyebrow'
import SectionTitle from '../components/SectionTitle'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import TeacherRegisterCta from '../components/TeacherRegisterCta'
import {
  categoryTiles,
  learningSteps,
  popularCourses,
  principles,
  stats,
} from '../data/courses'
import './LandingPage.css'

export default function LandingPage() {
  return (
    <>
      <SiteHeader />

      <main className="landing">
        {/* Hero */}
        <section className="landing__hero">
          <div>
            <Eyebrow>240 курсов · 86 преподавателей</Eyebrow>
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

        {/* Популярные курсы */}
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
          <div className="landing__courses">
            {popularCourses.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                footer={
                  <div className="landing__course-footer">
                    <Eyebrow>{course.students} студентов</Eyebrow>
                    <Button kind="secondary" size="sm" to="/login">
                      Записаться
                    </Button>
                  </div>
                }
              />
            ))}
          </div>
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
    </>
  )
}
