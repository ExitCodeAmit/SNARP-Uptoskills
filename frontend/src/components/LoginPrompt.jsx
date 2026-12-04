import { useCallback, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { X, SignIn, UserPlus } from '@phosphor-icons/react'
import { Overlay } from './Overlay'
import { LoginGateContext } from '../login-gate'
import logo from '../assets/logo.png'
import './LoginPrompt.css'

const MESSAGES = {
  like: 'Log in to like posts and papers.',
  comment: 'Log in to join the conversation.',
  share: 'Log in to share posts with others.',
  save: 'Log in to save posts and papers to your collections.',
  report: 'Log in to report a post.',
  pdf: 'Log in to read and download papers.',
  following: 'Log in to see posts from researchers you follow.',
  follow: 'Log in to follow researchers.',
  message: 'Log in to message researchers.',
  ask: 'Log in to ask Paper chat about this paper.',
  scroll: 'You’re exploring a lot! Log in or create a free account to keep reading, follow researchers and join the conversation.',
  welcome: 'Create a free account to like, comment, follow researchers and share your own research.',
}
const TITLES = {
  scroll: 'Enjoying SNARP?',
  welcome: 'Welcome to SNARP',
}

// Login / sign-up popup for guests. After logging in they come back to the page they were on.
export function LoginPrompt({ action, onClose }) {
  const location = useLocation()
  const next = encodeURIComponent(`${location.pathname}${location.search}`)
  return (
    <Overlay className="login-prompt" labelledBy="login-prompt-title" onClose={onClose}>
      <button type="button" className="icon-btn login-prompt-close" onClick={onClose} aria-label="Close and keep browsing"><X size={18} /></button>
      <img className="login-prompt-logo" src={logo} alt="" />
      <h2 id="login-prompt-title">{TITLES[action] ?? 'Join SNARP to take part'}</h2>
      <p className="login-prompt-text">{MESSAGES[action] ?? 'Log in or create a free account to continue.'}</p>
      <div className="login-prompt-actions">
        <Link to={`/login?next=${next}`} className="btn btn-primary btn-block"><SignIn size={18} /> Log in</Link>
        <Link to={`/signup?next=${next}`} className="btn btn-secondary btn-block"><UserPlus size={18} /> Create a free account</Link>
      </div>
      <button type="button" className="link-btn login-prompt-later" onClick={onClose}>Not now, keep browsing</button>
    </Overlay>
  )
}

// Wrap public (guest) pages in this so that likes, comments, shares and the like ask the visitor to log in.
export function LoginGateProvider({ children }) {
  const [action, setAction] = useState(null)
  const ask = useCallback((reason = 'default') => setAction(reason), [])
  return (
    <LoginGateContext.Provider value={ask}>
      {children}
      {action && <LoginPrompt action={action} onClose={() => setAction(null)} />}
    </LoginGateContext.Provider>
  )
}
