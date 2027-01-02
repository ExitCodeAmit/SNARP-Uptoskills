import { useEffect, useRef, useState } from 'react'
import { CaretDown, Check } from '@phosphor-icons/react'

// Dropdown with an icon per option. Options are { value, label, icon, count? }.
export default function SavedDropdown({ label, value, options, onChange, align = 'left', disabled = false }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const selected = options.find((option) => option.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return undefined
    root.current.querySelector('[aria-selected="true"]')?.focus()
    const outside = (event) => { if (!root.current.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => { setOpen(false); trigger.current.focus() }
  const onKeyDown = (event) => {
    if (!open) {
      if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) }
      return
    }
    if (event.key === 'Escape') { event.preventDefault(); close(); return }
    const items = [...root.current.querySelectorAll('[role="option"]')]
    const at = items.indexOf(document.activeElement)
    const next = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    items[next].focus()
  }

  return (
    <div className={`saved-dropdown align-${align}`} ref={root} onKeyDown={onKeyDown}
      onBlur={(event) => { if (event.relatedTarget && !root.current.contains(event.relatedTarget)) setOpen(false) }}>
      <button type="button" ref={trigger} className="saved-dropdown-trigger" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${selected.label}`} onClick={() => setOpen((current) => !current)}>
        <selected.icon size={18} /><span>{selected.label}</span><CaretDown size={14} />
      </button>
      {open && (
        <div className="saved-dropdown-menu" role="listbox" aria-label={label}>
          {options.map(({ value: key, label: text, icon: Icon, count }) => (
            <button key={key} type="button" role="option" aria-selected={key === value} tabIndex={-1} onClick={() => { onChange(key); close() }}>
              <Icon size={18} /><span>{text}</span>
              {count !== undefined && <b>{count}</b>}
              <Check size={15} weight="bold" className="saved-dropdown-check" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
