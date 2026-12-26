import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DotsThreeOutline, X } from '@phosphor-icons/react'

export default function ConsoleDock({ label, items, active, onSelect }) {
  const flagged = items.filter((item) => item.dock)
  const primary = items.length <= 8 ? items : (flagged.length ? flagged : items.slice(0, 4)).slice(0, 4)
  const rest = items.filter((item) => !primary.includes(item))
  const [open, setOpen] = useState(false)
  const [pill, setPill] = useState(null)
  const barRef = useRef(null)
  const activeInRest = rest.some((item) => item.id === active)
  const activeKey = activeInRest || open ? '__more' : active
  const restBadge = rest.reduce((sum, item) => sum + (item.badge > 0 ? item.badge : 0), 0)

  useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar) return undefined
    const place = () => {
      const button = bar.querySelector(`[data-key="${activeKey}"]`)
      setPill(button ? { x: button.offsetLeft, w: button.offsetWidth } : null)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [activeKey, items.length])

  useEffect(() => {
    if (!open) return undefined
    const close = (event) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])

  const choose = (id) => { setOpen(false); onSelect(id) }
  const current = rest.find((item) => item.id === active)

  return (
    <div className="console-dock-wrap">
      {open && <button type="button" className="console-dock-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
      {open && (
        <div className="console-dock-sheet" role="menu" aria-label={`More ${label.toLowerCase()}`}>
          {rest.map(({ id, label: text, icon: Icon, badge }) => (
            <button key={id} type="button" role="menuitem" className={active === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined} onClick={() => choose(id)}>
              <span className="console-dock-sheet-icon"><Icon size={20} /></span>
              <span>{text}</span>
              {badge > 0 && <b className="console-dock-badge">{badge}</b>}
            </button>
          ))}
        </div>
      )}
      <nav ref={barRef} className={`console-dock${items.length > 5 ? ' is-dense' : ''}`} aria-label={label}>
        {pill && <span className="console-dock-pill" aria-hidden="true" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
        {primary.map(({ id, label: text, short, icon: Icon, badge }) => (
          <button key={id} type="button" data-key={id} className={activeKey === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined} aria-label={text} title={text} onClick={() => choose(id)}>
            <span className="console-dock-icon"><Icon size={21} weight={activeKey === id ? 'fill' : 'regular'} />{badge > 0 && <b className="console-dock-dot" aria-label={`${badge} waiting`} />}</span>
            <span className="console-dock-label">{short ?? text}</span>
          </button>
        ))}
        {rest.length > 0 && (
          <button type="button" data-key="__more" className={activeKey === '__more' ? 'active' : ''} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
            <span className="console-dock-icon">{open ? <X size={21} weight="bold" /> : current ? <current.icon size={21} weight="fill" /> : <DotsThreeOutline size={21} />}{!open && restBadge > 0 && <b className="console-dock-dot" />}</span>
            <span className="console-dock-label">{open ? 'Close' : current ? (current.short ?? current.label) : 'More'}</span>
          </button>
        )}
      </nav>
    </div>
  )
}
