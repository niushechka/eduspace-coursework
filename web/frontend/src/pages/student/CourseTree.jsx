import { useState } from 'react'
import { Link } from 'react-router-dom'
import Eyebrow from '../../components/Eyebrow'
import Chevron from '../../components/icons/Chevron'
import { itemPath } from '../../utils/learning'
import './CourseTree.css'

const typeLabel = { test: 'Тест', homework: 'ДЗ' }

/** Дерево модулей курса со статусами элементов и последовательным открытием (из API /student/courses/:id). */
export default function CourseTree({ courseId, modules = [], activeKey }) {
  const [overrides, setOverrides] = useState({})

  return (
    <nav className="tree" aria-label="Программа курса">
      {modules.map((module) => {
        const items = module.items ?? []
        const hasActive = items.some((item) => (item.key ?? `${item.type}:${item.id}`) === activeKey)
        const hasCurrent = items.some((item) => item.status === 'current')
        const open = overrides[module.id] ?? (hasActive || hasCurrent)
        const doneCount = items.filter((item) => item.done).length
        const panelId = `tree-${module.id}`

        return (
          <div className="tree__module" key={module.id}>
            <button
              type="button"
              className="tree__head"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOverrides((prev) => ({ ...prev, [module.id]: !open }))}
            >
              <span className="tree__chevron" aria-hidden="true">
                <Chevron />
              </span>
              <span className="tree__title">{module.title}</span>
              <span className="tree__count">
                {doneCount}/{items.length}
              </span>
            </button>

            {open && (
              <ul className="tree__list" id={panelId}>
                {items.map((item) => {
                  const key = item.key ?? `${item.type}:${item.id}`
                  const active = key === activeKey
                  const locked = item.status === 'locked' || item.locked
                  const rowClass = ['tree__item', active && 'is-active', locked && 'is-locked']
                    .filter(Boolean)
                    .join(' ')
                  const content = (
                    <>
                      <span
                        className={item.done ? 'tree__mark tree__mark--done' : 'tree__mark'}
                        aria-hidden="true"
                      >
                        {item.done ? '✓' : ''}
                      </span>
                      <span className="tree__name">{item.title}</span>
                      {typeLabel[item.type] && <Eyebrow>{typeLabel[item.type]}</Eyebrow>}
                      {locked && <Eyebrow>закрыт</Eyebrow>}
                    </>
                  )
                  return (
                    <li key={key}>
                      {locked ? (
                        <span className={rowClass} aria-disabled="true">
                          {content}
                        </span>
                      ) : (
                        <Link
                          to={itemPath(courseId, item)}
                          className={rowClass}
                          aria-current={active ? 'page' : undefined}
                        >
                          {content}
                          <span className="visually-hidden">
                            {item.done ? ' — пройдено' : ''}
                          </span>
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}
