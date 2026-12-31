import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { COOKIE_NOTICE_KEY } from '../legalContent'

const seen = () => {
  try {
    return localStorage.getItem(COOKIE_NOTICE_KEY) === '1'
  } catch {
    return false
  }
}

export default function CookieNotice() {
  const [hidden, setHidden] = useState(seen)
  const { pathname } = useLocation()
  if (hidden || pathname === '/privacy') return null
  const close = () => {
    try {
      localStorage.setItem(COOKIE_NOTICE_KEY, '1')
    } catch {
      return setHidden(true)
    }
    setHidden(true)
  }
  return (
    <div className="cookie-notice" role="region" aria-label="Cookie notice">
      <p>We use one essential cookie to keep you signed in. No tracking. <Link to="/privacy">Privacy Policy</Link></p>
      <button type="button" className="btn btn-primary btn-sm" onClick={close}>OK</button>
    </div>
  )
}
