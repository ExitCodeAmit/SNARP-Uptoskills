import { useState } from 'react'

const isDigit = (char) => char >= '0' && char <= '9'

export default function RollingNumber({ value, format = String, className = '' }) {
  const text = format(value)
  const [shown, setShown] = useState({ value, text })
  const [roll, setRoll] = useState(null)
  if (shown.value !== value) {
    setRoll({ from: shown.text, up: value > shown.value, id: (roll?.id ?? 0) + 1 })
    setShown({ value, text })
  }

  const chars = [...text]
  const from = roll ? [...roll.from] : []
  const dir = roll?.up ? 'up' : 'down'

  return (
    <span className={`roll ${className}`}>
      {chars.map((char, index) => {
        const place = chars.length - index
        const old = from[from.length - place]
        const changed = roll && isDigit(char) && old !== undefined && old !== char
        return (
          <span className="roll-col" key={place}>
            {changed ? (
              <>
                <span key={`out-${roll.id}`} className={`roll-out roll-${dir}`} aria-hidden="true">{old}</span>
                <span key={`in-${roll.id}`} className={`roll-in roll-${dir}`}>{char}</span>
              </>
            ) : char}
          </span>
        )
      })}
    </span>
  )
}
