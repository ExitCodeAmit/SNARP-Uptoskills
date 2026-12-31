import { ArrowLeft, Compass } from '@phosphor-icons/react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { usePageTitle } from '../pageTitle'

export default function NotFound() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  usePageTitle('Page not found')
  const canGoBack = typeof window !== 'undefined' && window.history.state?.idx > 0
  return (
    <div className="page status-page">
      <div className="panel status-card" role="alert">
        <span className="status-icon" aria-hidden="true"><Compass size={30} weight="duotone" /></span>
        <p className="status-code">404</p>
        <h1>Page not found</h1>
        <code className="status-path">{pathname}</code>
        <div className="status-actions">
          {canGoBack && <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Go back</button>}
          <Link to="/" className="btn btn-primary">Back to feed</Link>
        </div>
      </div>
    </div>
  )
}
