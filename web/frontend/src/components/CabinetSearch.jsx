import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { groupResults, highlightParts, popularEntries, searchIndex } from '../utils/cabinetSearch'
import './CabinetSearch.css'

function Highlighted({ text, query }) {
  return highlightParts(text, query).map((part, i) =>
    part.match ? (
      <mark key={i} className="cabinet-search__mark">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  )
}

/**
 * Поиск по кабинету в шапке: разделы, курсы, уроки и задания, действия.
 * index — записи из buildIndex(); fallbackTo — куда вести по Enter без выбранного результата
 * (получает `?q=запрос`); onAction(name) — выполнение действий вроде «Выйти».
 */
export default function CabinetSearch({ placeholder, index, fallbackTo, onAction }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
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
  const flat = view.groups.flatMap((group) => group.options)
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
    reset()
    inputRef.current?.blur()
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
        else if (trimmed && fallbackTo) {
          reset()
          inputRef.current?.blur()
          navigate(`${fallbackTo}?q=${encodeURIComponent(trimmed)}`)
        }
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
                      <Highlighted text={item.title} query={trimmed} />
                    </span>
                    {item.hint && <span className="cabinet-search__hint">{item.hint}</span>}
                  </div>
                ))}
              </div>
            ))}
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
