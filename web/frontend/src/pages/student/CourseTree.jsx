import { useState } from 'react'
import { Link } from 'react-router-dom'
import Eyebrow from '../../components/Eyebrow'
import { getCurriculum } from '../../data/curricula'
import { isDone, itemPath, itemStatus } from '../../utils/learning'
import './CourseTree.css'

const typeLabel = { test: 'Тест', homework: 'ДЗ' }

/** Дерево модулей курса со статусами элементов и последовательным открытием. */
export default function CourseTree({ slug, data, activeId }) {
  const modules = getCurriculum(slug) ?? []
  const [overrides, setOverrides] = useState({})

  return (
    <nav className="tree" aria-label="Программа курса">
      {modules.map((module, moduleIndex) => {
        const hasActive = module.items.some((item) => item.id === activeId)
        const hasCurrent = module.items.some((item) => itemStatus(data, slug, item) === 'current')
        const open = overrides[module.id] ?? (hasActive || hasCurrent)
        const doneCount = module.items.filter((item) => isDone(data, slug, item.id)).length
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
                {open ? '▾' : '▸'}
              </span>
              <span className="tree__title">{module.title}</span>
              <span className="tree__count">
                {doneCount}/{module.items.length}
              </span>
            </button>

            {open && (
              <ul className="tree__list" id={panelId}>
                {module.items.map((item) => {
                  const status = itemStatus(data, slug, { ...item, moduleIndex })
                  const active = item.id === activeId
                  const locked = status === 'locked'
                  const rowClass = ['tree__item', active && 'is-active', locked && 'is-locked']
                    .filter(Boolean)
                    .join(' ')
                  const content = (
                    <>
                      <span
                        className={status === 'done' ? 'tree__mark tree__mark--done' : 'tree__mark'}
                        aria-hidden="true"
                      >
                        {status === 'done' ? '✓' : ''}
                      </span>
                      <span className="tree__name">{item.title}</span>
                      {typeLabel[item.type] && <Eyebrow>{typeLabel[item.type]}</Eyebrow>}
                      {locked && <Eyebrow>закрыт</Eyebrow>}
                    </>
                  )
                  return (
                    <li key={item.id}>
                      {locked ? (
                        <span className={rowClass} aria-disabled="true">
                          {content}
                        </span>
                      ) : (
                        <Link
                          to={itemPath(slug, item)}
                          className={rowClass}
                          aria-current={active ? 'page' : undefined}
                        >
                          {content}
                          <span className="visually-hidden">
                            {status === 'done' ? ' — пройдено' : ''}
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
