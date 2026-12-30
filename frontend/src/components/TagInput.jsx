import { useState } from 'react'
import { X } from '@phosphor-icons/react'

export default function TagInput({ id, value, onChange, max, maxLength, placeholder, invalid, describedBy }) {
  const [draft, setDraft] = useState('')
  const full = value.length >= max

  const add = (raw) => {
    const parts = raw.split(/[,\n]/).map((part) => part.trim().slice(0, maxLength)).filter(Boolean)
    if (!parts.length) return
    const next = [...value]
    for (const part of parts) {
      if (next.length >= max) break
      if (!next.some((item) => item.toLowerCase() === part.toLowerCase())) next.push(part)
    }
    onChange(next)
    setDraft('')
  }

  const keyDown = (event) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className={`tag-input ${invalid ? 'is-invalid' : ''}`} onClick={(event) => event.currentTarget.querySelector('input')?.focus()}>
      {value.map((item) => (
        <span className="tag-input-chip" key={item}>
          {item}
          <button type="button" onClick={(event) => { event.stopPropagation(); onChange(value.filter((tag) => tag !== item)) }} aria-label={`Remove ${item}`}><X size={11} weight="bold" /></button>
        </span>
      ))}
      <input id={id} value={draft} disabled={full} aria-describedby={describedBy}
        onChange={(event) => (event.target.value.includes(',') ? add(event.target.value) : setDraft(event.target.value))}
        onKeyDown={keyDown} onBlur={() => add(draft)} onPaste={(event) => { const text = event.clipboardData.getData('text'); if (/[,\n]/.test(text)) { event.preventDefault(); add(text) } }}
        placeholder={full ? `Limit of ${max} reached` : value.length ? 'Add another' : placeholder} maxLength={maxLength} />
    </div>
  )
}
