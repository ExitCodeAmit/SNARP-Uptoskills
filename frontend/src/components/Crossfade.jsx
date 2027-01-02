import { useEffect, useState } from 'react'

export const CROSSFADE_MS = 200

export default function Crossfade({ loading, skeleton, children, className = '' }) {
  const [wasLoading, setWasLoading] = useState(loading)
  const [swapping, setSwapping] = useState(false)
  if (wasLoading !== loading) {
    setWasLoading(loading)
    setSwapping(!loading)
  }

  useEffect(() => {
    if (!swapping) return undefined
    const timer = setTimeout(() => setSwapping(false), CROSSFADE_MS)
    return () => clearTimeout(timer)
  }, [swapping])

  return (
    <div className={`xfade ${swapping ? 'is-swapping' : ''} ${className}`} aria-busy={loading || undefined}>
      <div className="xfade-live">{loading ? skeleton : children}</div>
      {swapping && <div className="xfade-ghost" aria-hidden="true" inert>{skeleton}</div>}
    </div>
  )
}
