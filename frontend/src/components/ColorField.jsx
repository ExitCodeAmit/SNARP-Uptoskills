import { useState } from 'react'
import { isHexColor } from '../theme'

export default function ColorField({ label, value, fallback, warning, onChange }) {
  const [typed, setTyped] = useState(null)
  const shown = value ?? fallback
  const commitTyped = (text) => {
    const next = text.trim().startsWith('#') ? text.trim() : `#${text.trim()}`
    setTyped(text)
    if (isHexColor(next)) onChange(next.toLowerCase())
  }
  return (
    <div className={`ui-color-field ${warning ? 'has-warning' : ''}`}>
      <input type="color" value={shown} aria-label={label} onChange={(event) => { setTyped(null); onChange(event.target.value) }} />
      <span>
        {label}
        <input className="ui-color-hex" type="text" inputMode="text" spellCheck="false" maxLength={7} aria-label={`${label} hex`}
          value={typed ?? (value ?? '')} placeholder="Default" onChange={(event) => commitTyped(event.target.value)} onBlur={() => setTyped(null)} />
        {warning && <em className="ui-color-warn">{warning}</em>}
      </span>
    </div>
  )
}
