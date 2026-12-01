import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { groupResults, popularEntries, SEARCH_PATH, searchIndex } from '../utils/cabinetSearch'
import HighlightedText from './HighlightedText'
import './CabinetSearch.css'

/** Текущий запрос из URL, если открыта страница результатов, иначе пустая строка. */
function queryFromLocation({ pathname, search }) {
  return pathname === SEARCH_PATH ? (new URLSearchParams(search).get('q') ?? '') : ''
}

/**
 * Поиск по кабинету в шапке: разделы, курсы, уроки и задания, действия.
 * index — записи из buildIndex(); последним пунктом списка — «Показать все результаты»,
 * он же срабатывает по Enter без выбранного результата (страница /search?q=запрос);
 * onAction(name) — выполнение действий вроде «Выйти». На странице /search поле показывает её запрос.
 */
export default function CabinetSearch({ placeholder, index, onAction }) {
  const navigate = useNavigate()
  const location = useLocation()
  const urlQuery = queryFromLocation(location)
  const [query, setQuery] = useState(urlQuery)
  const [syncedUrlQuery, setSyncedUrlQuery] = useState(urlQuery)
  if (syncedUrlQuery !== urlQuery) {
    // запрос в адресной строке сменился (поиск на странице /search, «назад») — поле следует за ним
    setSyncedUrlQuery(urlQuery)
    setQuery(urlQuery)
  }
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const uid = useId()
  const listId = `${uid}-list`

  const trimmed = query.trim()
  const found = useMemo(() => searchIndex(index, trimmed), [index, trimmed])
  const suggestions = useMemo(() => groupResults(popularEntries(index)), [index])
  const view = trimmed ? found : suggestions
  const allOption = trimmed
    ? {
        item: {
          id: 'search:all',
          title: `Показать все результаты по «${trimmed}»`,
          hint: found.total > 0 ? 'Полный список на отдельной странице' : '',
          to: `${SEARCH_PATH}?q=${encodeURIComponent(trimmed)}`,
          isAll: true,
        },
        position: view.total,
      }
    : null
  const flat = [...view.groups.flatMap((group) => group.options), ...(allOption ? [allOption] : [])]
  const showEmpty = Boolean(trimmed) && found.total === 0
  const expanded = open && (flat.length > 0 || showEmpty)
  const optionId = (position) => `${uid}-opt-${position}`

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const reset = () => {
    setQuery('')
    setOpen(false)
    setActive(-1)
  }

  const choose = (item) => {
    inputRef.current?.blur()
    if (item.isAll) {
      // запрос остаётся в поле — страница результатов покажет его же
      setOpen(false)
      setActive(-1)
      navigate(item.to)
      return
    }
    reset()
    if (item.action) onAction?.(item.action)
    else navigate(item.to)
  }

  const handleChange = (event) => {
    setQuery(event.target.value)
    setActive(-1)
    setOpen(true)
  }

  const handleKeyDown = (event) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault()
        if (!expanded) {
          setOpen(true)
          return
        }
        if (flat.length === 0) return
        const last = flat.length - 1
        setActive((prev) => {
          if (event.key === 'ArrowDown') return prev >= last ? 0 : prev + 1
          return prev <= 0 ? last : prev - 1
        })
        break
      }
      case 'Enter': {
        event.preventDefault()
        const current = expanded ? flat[active] : null
        if (current) choose(current.item)
        else if (allOption) choose(allOption.item)
        break
      }
      case 'Escape':
        reset()
        inputRef.current?.blur()
        break
      case 'Tab':
        setOpen(false)
        setActive(-1)
        break
      default:
    }
  }

  return (
    <div className="cabinet-search" role="search" ref={rootRef}>
      <svg
        className="cabinet-search__icon"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        className="cabinet-search__input"
        placeholder={placeholder}
        aria-label={placeholder}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        value={query}
        onChange={handleChange}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
      />

      {expanded && (
        <div className="cabinet-search__panel">
          <div
            id={listId}
            role="listbox"
            aria-label={trimmed ? 'Результаты поиска' : 'Популярные запросы'}
            // не даём списку забрать фокус у поля при клике
            onMouseDown={(event) => event.preventDefault()}
          >
            {view.groups.map((group) => (
              <div key={group.id} role="group" aria-labelledby={`${uid}-g-${group.id}`}>
                <div className="cabinet-search__group" id={`${uid}-g-${group.id}`}>
                  {trimmed ? group.label : 'Популярное'}
                </div>
                {group.options.map(({ item, position }) => (
                  <div
                    key={item.id}
                    id={optionId(position)}
                    role="option"
                    aria-selected={position === active}
                    className={
                      position === active
                        ? 'cabinet-search__option is-active'
                        : 'cabinet-search__option'
                    }
                    onMouseMove={() => {
                      if (active !== position) setActive(position)
                    }}
                    onClick={() => choose(item)}
                  >
                    <span className="cabinet-search__title">
                      <HighlightedText text={item.title} query={trimmed} />
                    </span>
                    {item.hint && <span className="cabinet-search__hint">{item.hint}</span>}
                  </div>
                ))}
              </div>
            ))}
            {allOption && (
              <div
                id={optionId(allOption.position)}
                role="option"
                aria-selected={allOption.position === active}
                className={
                  allOption.position === active
                    ? 'cabinet-search__option cabinet-search__option--all is-active'
                    : 'cabinet-search__option cabinet-search__option--all'
                }
                onMouseMove={() => {
                  if (active !== allOption.position) setActive(allOption.position)
                }}
                onClick={() => choose(allOption.item)}
              >
                <span className="cabinet-search__title">{allOption.item.title} →</span>
              </div>
            )}
          </div>

          {showEmpty && (
            <div className="cabinet-search__empty" role="status">
              <strong>Ничего не найдено</strong>
              <span>Попробуйте искать по разделам, курсам, урокам или сертификатам.</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
