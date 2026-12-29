import { useLayoutEffect, useRef, useState } from 'react'
import { CaretDown } from '@phosphor-icons/react'

export function ReadMore({ text, lines = 4, className = '' }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const measure = () => {
      if (open) return
      setOverflows(node.scrollHeight - node.clientHeight > 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [text, open, lines])

  return (
    <div className="read-more">
      <p ref={ref} className={`${className} ${open ? '' : 'is-clamped'}`} style={{ '--read-lines': lines }}>{text}</p>
      {(overflows || open) && (
        <button type="button" className="read-more-btn" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? 'Show less' : 'Read more'} <CaretDown size={12} weight="bold" className={open ? 'is-up' : ''} />
        </button>
      )}
    </div>
  )
}

export function MoreList({ items, limit, render, className = '', as: Tag = 'ul', moreLabel = 'more' }) {
  const [open, setOpen] = useState(false)
  const hidden = items.length - limit
  const shown = open || hidden <= 0 ? items : items.slice(0, limit)
  return (
    <>
      <Tag className={className}>{shown.map(render)}</Tag>
      {hidden > 0 && (
        <button type="button" className="read-more-btn" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? 'Show less' : `+${hidden} ${moreLabel}`} <CaretDown size={12} weight="bold" className={open ? 'is-up' : ''} />
        </button>
      )}
    </>
  )
}
