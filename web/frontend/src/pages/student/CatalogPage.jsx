import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useCatalog } from '../../api/useCatalog'
import Button from '../../components/Button'
import Card from '../../components/Card'
import Check from '../../components/Check'
import CourseCard from '../../components/CourseCard'
import CourseCover from '../../components/CourseCover'
import EnrollConfirmDialog from '../../components/EnrollConfirmDialog'
import Eyebrow from '../../components/Eyebrow'
import PageHeader from '../../components/PageHeader'
import PageShell from '../../components/PageShell'
import Pagination from '../../components/Pagination'
import ProgressBar from '../../components/ProgressBar'
import Select from '../../components/Select'
import Table from '../../components/Table'
import Tabs from '../../components/Tabs'
import Tag from '../../components/Tag'
import { useAuth } from '../../context/useAuth'
import { useStudentData } from '../../context/useStudentData'
import { durations, levels, matchesCatalogQuery, sortOptions } from '../../utils/catalog'
import { enrollDialogFor, resolveEnrollConfirm } from '../../utils/enrollDialog'
import { plural } from '../../utils/format'
import './CatalogPage.css'

const PER_PAGE_OPTIONS = [6, 12, 24, 48]
const DEFAULT_PER_PAGE = PER_PAGE_OPTIONS[0]
const perPageSelectOptions = PER_PAGE_OPTIONS.map((value) => ({ value, label: String(value) }))

const sorters = {
  popular: (a, b) => b.students - a.students,
  title: (a, b) => a.title.localeCompare(b.title, 'ru'),
  hours: (a, b) => a.hours - b.hours,
}

/**
 * Каталог курсов и вкладка «Мои курсы».
 * Каталог доступен без входа (запись требует авторизации), «Мои курсы» — только студенту.
 */
export default function CatalogPage({ tab = 'catalog' }) {
  const navigate = useNavigate()
  const { user: account, logout } = useAuth()
  // запись и «Мои курсы» — только для студента; преподаватель видит каталог как витрину
  const user = account?.role === 'student' ? account : null
  const {
    data,
    loading: studentLoading,
    error: studentError,
    reload: reloadStudent,
    requestEnrollment,
    cancelEnrollment,
  } = useStudentData()
  const { categories, courses, loading, error, reload } = useCatalog()
  const [searchParams, setSearchParams] = useSearchParams()

  const query = searchParams.get('q') ?? ''
  const [selectedCategories, setSelectedCategories] = useState([])
  const [selectedLevels, setSelectedLevels] = useState([])
  const [selectedDurations, setSelectedDurations] = useState([])
  const [sort, setSort] = useState('popular')
  const [confirmId, setConfirmId] = useState(null)
  const [enrollCourse, setEnrollCourse] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState('')

  const myCourses = (data.courses ?? []).filter(
    (entry) => entry.enrollment?.uiStatus === 'enrolled' || entry.enrollment?.uiStatus === 'pending',
  )

  // уровни — из данных курсов (в порядке «от простого к сложному»), неизвестные из API — в конце
  const levelOptions = [
    ...levels,
    ...[...new Set(courses.map((course) => course.level))].filter((name) => name && !levels.includes(name)),
  ]
  const durationTests = durations.filter((item) => selectedDurations.includes(item.value))

  const filtered = courses
    .filter((course) => matchesCatalogQuery(course, query))
    .filter((course) => selectedCategories.length === 0 || selectedCategories.includes(course.category))
    .filter((course) => selectedLevels.length === 0 || selectedLevels.includes(course.level))
    .filter((course) => durationTests.length === 0 || durationTests.some((item) => item.test(course.hours)))
    .sort(sorters[sort])

  // страница и размер страницы — в URL (?page=2&perPage=12); значения по умолчанию не пишем
  const perPageParam = Number(searchParams.get('perPage'))
  const perPage = PER_PAGE_OPTIONS.includes(perPageParam) ? perPageParam : DEFAULT_PER_PAGE
  const pageParam = Number.parseInt(searchParams.get('page') ?? '', 10)
  const requestedPage = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1
  const total = filtered.length
  const pages = Math.max(1, Math.ceil(total / perPage))
  const page = Math.min(requestedPage, pages)
  const rangeFrom = total === 0 ? 0 : (page - 1) * perPage + 1
  const rangeTo = Math.min(total, page * perPage)
  const visible = filtered.slice((page - 1) * perPage, page * perPage)
  const catalogReady = !(loading && courses.length === 0)

  const resultsRef = useRef(null)

  // После rename/delete категории убираем устаревшие имена из выбранных фильтров
  useEffect(() => {
    if (categories.length === 0) return
    setSelectedCategories((prev) => {
      const next = prev.filter((name) => categories.includes(name))
      return next.length === prev.length ? prev : next
    })
  }, [categories])

  // page за пределами диапазона приводим к последней странице и в адресной строке
  useEffect(() => {
    if (!catalogReady || requestedPage === page) return
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (page > 1) next.set('page', String(page))
        else next.delete('page')
        return next
      },
      { replace: true },
    )
  }, [catalogReady, requestedPage, page, setSearchParams])

  /** Обновить параметры URL: null и значения по умолчанию удаляются. */
  const patchParams = (patch, replace = true) => {
    const next = new URLSearchParams(searchParams)
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    })
    setSearchParams(next, { replace })
  }

  // смена фильтров, поиска, категории, сортировки — всегда на первую страницу
  const resetPage = () => {
    if (searchParams.has('page')) patchParams({ page: null })
  }

  const setQuery = (value) => patchParams({ q: value, page: null })

  const scrollToResults = () => {
    const node = resultsRef.current
    if (!node) return
    if (node.getBoundingClientRect().top >= 0) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }))
  }

  const changePage = (value) => {
    patchParams({ page: value > 1 ? value : null }, false)
    scrollToResults()
  }

  const changePerPage = (value) => {
    const size = Number(value)
    patchParams({ perPage: size === DEFAULT_PER_PAGE ? null : size, page: null })
    scrollToResults()
  }

  const toggleCategory = (name) => {
    setSelectedCategories((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    )
    resetPage()
  }

  const toggleIn = (setter, value) => {
    setter((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]))
    resetPage()
  }

  const clearLevels = () => {
    setSelectedLevels([])
    resetPage()
  }

  const clearDurations = () => {
    setSelectedDurations([])
    resetPage()
  }

  const resetFilters = () => {
    setSelectedCategories([])
    setSelectedLevels([])
    setSelectedDurations([])
    setSort('popular')
    setQuery('')
  }

  const openEnrollDialog = (event, course) => {
    event.preventDefault()
    event.stopPropagation()
    setActionError('')
    setEnrollCourse(course)
  }

  const closeEnrollDialog = () => {
    if (busyId) return
    setEnrollCourse(null)
  }

  const confirmEnroll = async () => {
    if (!enrollCourse || busyId) return
    const course = enrollCourse
    const { mode } = enrollDialogFor(account, course.title)
    setActionError('')
    setBusyId(course.id)
    try {
      await resolveEnrollConfirm({
        mode,
        course,
        navigate,
        logout,
        onEnroll: mode === 'enroll' ? (item) => requestEnrollment(item.id) : undefined,
      })
      setEnrollCourse(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось подать заявку на курс')
      setEnrollCourse(null)
    } finally {
      setBusyId(null)
    }
  }

  const handleCancel = async (courseId) => {
    if (busyId) return
    setActionError('')
    setBusyId(courseId)
    try {
      await cancelEnrollment(courseId)
      setConfirmId(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось отменить запись')
    } finally {
      setBusyId(null)
    }
  }

  const enrollmentFooter = (course) => {
    if (!user) {
      // гость или преподаватель/админ — открываем диалог (вход или смена аккаунта)
      return (
        <Button kind="secondary" size="sm" full onClick={(event) => openEnrollDialog(event, course)}>
          Записаться
        </Button>
      )
    }
    const enrollment = data.enrollments?.[course.id]
    const busy = busyId === course.id
    if (enrollment?.uiStatus === 'enrolled') {
      return (
        <div className="catalog__card-row">
          <Tag tone="blue">Вы записаны</Tag>
        </div>
      )
    }
    if (enrollment?.uiStatus === 'pending') {
      return (
        <div className="catalog__card-row">
          <Tag tone="flame">Заявка на рассмотрении</Tag>
          <Button
            kind="ghost"
            size="sm"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              handleCancel(course.id)
            }}
          >
            Отозвать
          </Button>
        </div>
      )
    }
    if (enrollment?.status === 'expelled') {
      return <Tag tone="truffle">Вы исключены с курса</Tag>
    }
    return (
      <Button
        kind="secondary"
        size="sm"
        full
        disabled={busy}
        onClick={(event) => openEnrollDialog(event, course)}
      >
        {busy ? 'Отправляем…' : 'Записаться'}
      </Button>
    )
  }

  const tabs = user
    ? [
        { key: 'catalog', label: 'Каталог', to: '/catalog' },
        { key: 'my', label: `Мои курсы — ${myCourses.length}`, to: '/my-courses' },
      ]
    : null

  const myRows = myCourses.map((entry) => {
    const { enrollment, course, progress } = entry
    const enrolled = enrollment?.uiStatus === 'enrolled'
    const completed = enrollment?.status === 'completed'
    const blocked = course.status === 'blocked'
    const confirming = confirmId === course.id
    const busy = busyId === course.id
    const percent = progress?.percent ?? 0

    return [
      <div className="my-course" key="course">
        <div className="my-course__cover">
          <CourseCover variant={course.cover ?? course.id % 6} height={44} radius={0} />
        </div>
        <div>
          <div className="my-course__title">
            {enrolled && !blocked ? (
              <Link className="my-course__link" to={`/courses/${course.id}`}>
                {course.title}
              </Link>
            ) : (
              course.title
            )}
          </div>
          <div className="my-course__teacher">{course.teacher?.name ?? ''}</div>
        </div>
      </div>,
      blocked ? (
        <Tag tone="truffle" key="status">
          Заблокирован
        </Tag>
      ) : enrolled ? (
        <Tag tone="blue" key="status">
          {completed ? 'Завершён' : 'Обучение'}
        </Tag>
      ) : (
        <Tag tone="flame" key="status">
          Заявка на рассмотрении
        </Tag>
      ),
      enrolled && !blocked ? (
        <div className="my-course__progress" key="progress">
          <ProgressBar value={percent} label={`Прогресс по курсу «${course.title}»`} />
          <Eyebrow color="var(--abyss)">{percent}%</Eyebrow>
        </div>
      ) : (
        <span className="catalog__dash" key="progress">
          —
        </span>
      ),
      <div className="my-course__actions" key="actions">
        {confirming ? (
          <>
            <span className="my-course__confirm">Отписаться от курса?</span>
            <Button
              kind="danger"
              size="sm"
              disabled={busy}
              onClick={() => handleCancel(course.id)}
            >
              Да, отписаться
            </Button>
            <Button kind="secondary" size="sm" onClick={() => setConfirmId(null)}>
              Отмена
            </Button>
          </>
        ) : enrolled ? (
          <>
            {!completed && (
              <Button kind="danger" size="sm" onClick={() => setConfirmId(course.id)}>
                Отписаться
              </Button>
            )}
          </>
        ) : (
          <Button kind="danger" size="sm" disabled={busy} onClick={() => handleCancel(course.id)}>
            Отозвать заявку
          </Button>
        )}
      </div>,
    ]
  })

  return (
    <PageShell publicChrome={tab === 'catalog'}>
      <PageHeader
        title="Курсы"
        sub="Запись подтверждает преподаватель курса — обычно в течение дня"
      />

      {tabs && <Tabs items={tabs} label="Курсы" />}

      {actionError && (
        <p className="notice notice--danger" role="alert">
          {actionError}
        </p>
      )}

      {tab === 'my' && user ? (
        <div className="catalog__panel">
          {studentLoading && myCourses.length === 0 ? (
            <Card>
              <div className="catalog__empty-title" role="status">
                Загружаем ваши курсы…
              </div>
            </Card>
          ) : studentError && myCourses.length === 0 ? (
            <Card>
              <div className="catalog__empty-title">Не удалось загрузить курсы</div>
              <p className="catalog__empty-text">{studentError}</p>
              <Button kind="secondary" size="sm" onClick={reloadStudent}>
                Повторить
              </Button>
            </Card>
          ) : myCourses.length === 0 ? (
            <Card>
              <div className="catalog__empty-title">Вы пока не записаны на курсы</div>
              <p className="catalog__empty-text">Найдите подходящий курс в каталоге и подайте заявку.</p>
              <Button to="/catalog">Открыть каталог</Button>
            </Card>
          ) : (
            <Card pad={0}>
              <Table caption="Мои курсы" columns={['Курс', 'Статус', 'Прогресс', '']} rows={myRows} />
            </Card>
          )}
        </div>
      ) : (
        <div className="catalog__panel catalog__layout">
          <aside className="filters" aria-label="Фильтры каталога">
            <fieldset className="filters__group">
              <legend className="filters__legend">
                <Eyebrow>Категория</Eyebrow>
              </legend>
              {categories.map((name) => (
                <Check
                  key={name}
                  checked={selectedCategories.includes(name)}
                  onChange={() => toggleCategory(name)}
                  className="filters__check"
                >
                  <span className="filters__label">{name}</span>
                  <span className="filters__count">
                    <Eyebrow>{courses.filter((course) => course.category === name).length}</Eyebrow>
                  </span>
                </Check>
              ))}
            </fieldset>

            <fieldset className="filters__group">
              <legend className="filters__legend">
                <span className="filters__head">
                  <Eyebrow>
                    Уровень{selectedLevels.length > 0 ? ` — ${selectedLevels.length}` : ''}
                  </Eyebrow>
                  {selectedLevels.length > 0 && (
                    <button type="button" className="filters__reset" onClick={clearLevels}>
                      Сбросить
                    </button>
                  )}
                </span>
              </legend>
              {levelOptions.map((name) => (
                <Check
                  key={name}
                  checked={selectedLevels.includes(name)}
                  onChange={() => toggleIn(setSelectedLevels, name)}
                  className="filters__check"
                >
                  {name}
                </Check>
              ))}
            </fieldset>

            <fieldset className="filters__group">
              <legend className="filters__legend">
                <span className="filters__head">
                  <Eyebrow>
                    Длительность{selectedDurations.length > 0 ? ` — ${selectedDurations.length}` : ''}
                  </Eyebrow>
                  {selectedDurations.length > 0 && (
                    <button type="button" className="filters__reset" onClick={clearDurations}>
                      Сбросить
                    </button>
                  )}
                </span>
              </legend>
              <div className="filters__chips">
                {durations.map((item) => {
                  const on = selectedDurations.includes(item.value)
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={on ? 'chip chip--on' : 'chip'}
                      aria-pressed={on}
                      onClick={() => toggleIn(setSelectedDurations, item.value)}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <Button kind="ghost" size="sm" onClick={resetFilters}>
              Сбросить фильтры
            </Button>
          </aside>

          <section aria-label="Список курсов" ref={resultsRef} className="catalog__results">
            <div className="catalog__toolbar">
              <input
                type="search"
                className="catalog__search"
                placeholder="Курс или преподаватель, например «Python»"
                aria-label="Поиск по названию курса или преподавателю"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Select
                className="catalog__sort"
                aria-label="Сортировка"
                options={sortOptions}
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value)
                  resetPage()
                }}
              />
            </div>

            <div className="catalog__meta">
              <div className="catalog__count" aria-live="polite">
                {total > 0
                  ? `Показано ${rangeFrom}–${rangeTo} из ${total} ${plural(total, 'курса', 'курсов', 'курсов')}`
                  : `Найдено: ${total}`}
              </div>
              {total > 0 && (
                <div className="catalog__per-page">
                  <span className="catalog__per-page-label" id="catalog-per-page">
                    Показывать по:
                  </span>
                  <Select
                    className="catalog__per-page-select"
                    aria-labelledby="catalog-per-page"
                    options={perPageSelectOptions}
                    value={perPage}
                    onChange={(event) => changePerPage(event.target.value)}
                  />
                </div>
              )}
            </div>

            {error && courses.length === 0 ? (
              <Card>
                <div className="catalog__empty-title">Не удалось загрузить каталог</div>
                <p className="catalog__empty-text">{error}</p>
                <Button kind="secondary" size="sm" onClick={reload}>
                  Повторить
                </Button>
              </Card>
            ) : loading && courses.length === 0 ? (
              <Card>
                <div className="catalog__empty-title" role="status">
                  Загружаем курсы…
                </div>
              </Card>
            ) : total > 0 ? (
              <>
                <div className="catalog__grid">
                  {visible.map((course) => (
                    <CourseCard
                      key={course.id}
                      course={course}
                      to={`/catalog/${course.id}`}
                      footer={enrollmentFooter(course)}
                    />
                  ))}
                </div>
                <Pagination
                  className="catalog__pagination"
                  page={page}
                  pages={pages}
                  onChange={changePage}
                  label="Пагинация"
                />
              </>
            ) : (
              <Card>
                <div className="catalog__empty-title">Ничего не найдено</div>
                <p className="catalog__empty-text">Попробуйте убрать часть фильтров.</p>
                <Button kind="secondary" size="sm" onClick={resetFilters}>
                  Сбросить фильтры
                </Button>
              </Card>
            )}
          </section>
        </div>
      )}

      <EnrollConfirmDialog
        course={enrollCourse}
        account={account}
        busy={busyId === enrollCourse?.id}
        onCancel={closeEnrollDialog}
        onConfirm={confirmEnroll}
      />
    </PageShell>
  )
}
