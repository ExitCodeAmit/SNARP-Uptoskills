import { useEffect, useState } from 'react'
import { WifiHigh, WifiSlash } from '@phosphor-icons/react'

export default function OfflineBanner() {
  const [status, setStatus] = useState(() => (navigator.onLine ? 'online' : 'offline'))

  useEffect(() => {
    let timer
    const goOffline = () => {
      clearTimeout(timer)
      setStatus('offline')
    }
    const goOnline = () => {
      clearTimeout(timer)
      setStatus((current) => (current === 'offline' ? 'back' : 'online'))
      timer = setTimeout(() => setStatus('online'), 2500)
    }
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (status === 'online') return null
  const back = status === 'back'
  return (
    <div className={`offline-banner ${back ? 'is-online' : ''}`} role="status" aria-live="polite">
      {back ? <WifiHigh size={16} weight="bold" /> : <WifiSlash size={16} weight="bold" />}
      <span>{back ? 'Back online' : "You're offline"}</span>
    </div>
  )
}
