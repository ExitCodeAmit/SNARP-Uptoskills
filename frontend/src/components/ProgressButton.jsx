import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export const DONE_HOLD_MS = 1100

export default function ProgressButton({ busy, done, doneLabel = 'Done', children, className = '', disabled, ...rest }) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(done)
  const [showDone, setShowDone] = useState(false)
  if (seen !== done) {
    setSeen(done)
    setShowDone(Boolean(done))
  }

  useEffect(() => {
    if (!showDone) return undefined
    const timer = setTimeout(() => setShowDone(false), DONE_HOLD_MS)
    return () => clearTimeout(timer)
  }, [showDone, seen])

  const phase = busy ? 'busy' : showDone ? 'done' : 'idle'

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { offsetWidth: w, offsetHeight: h } = el
    el.style.setProperty('--pb-x', `${Math.max(0, (w - h) / 2)}px`)
    el.style.setProperty('--pb-r', `${h / 2}px`)
    el.style.setProperty('--pb-r0', `${Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2)}px`)
  }, [phase])

  return (
    <button ref={ref} className={`${className} pbtn is-${phase}`} disabled={disabled || phase !== 'idle'} aria-busy={busy || undefined} {...rest}>
      <span className="pbtn-label">{children}</span>
      <svg className="pbtn-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle className="pbtn-spin" cx="12" cy="12" r="9" />
        <path className="pbtn-check" pathLength="1" d="M6.5 12.5l3.75 3.75L17.5 8.5" />
      </svg>
      <span className="sr-only" role="status">{phase === 'done' ? doneLabel : ''}</span>
    </button>
  )
}
