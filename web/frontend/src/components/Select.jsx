import { useId } from 'react'
import './Select.css'

/** Выпадающий список с подписью. options: [{ value, label }] */
export default function Select({ label, options, className = '', ...selectProps }) {
  const id = useId()
  return (
    <div className={`select ${className}`}>
      {label && (
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
      )}
      <select id={id} className="select__control" {...selectProps}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
