import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { ArrowSquareOut, GearSix, Moon, SignOut, Sun } from '@phosphor-icons/react'
import { api, hasSession, markSignedOut } from '../api'
import { AdminDashboard } from '../pages/admin'
import DeskSettings from './DeskSettings'
import { setThemePreference, useApplyTheme } from '../theme'

function DeskBar({ user, onSignOut, theme }) {
  return (
    <header className="desk-bar">
      <a className="desk-bar-mark" href="/admin">SNARP <span>Editor&apos;s desk</span></a>
      <div className="desk-bar-right">
        <button type="button" className="icon-btn" onClick={() => setThemePreference(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
        <span className="desk-bar-user"><strong>{user.name}</strong><small>Super Admin</small></span>
        <Link className="btn btn-ghost btn-sm" to="/admin?tab=settings"><GearSix size={15} /> <span>Settings</span></Link>
        <a className="btn btn-ghost btn-sm" href="/" target="_blank" rel="noreferrer"><ArrowSquareOut size={15} /> <span>Open site</span></a>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}><SignOut size={15} /> <span>Sign out</span></button>
      </div>
    </header>
  )
}

function RedirectToMainLogin() {
  useEffect(() => {
    window.location.replace('/login')
  }, [])
  return null
}

function Desk() {
  const theme = useApplyTheme()
  const [session, setSession] = useState(() => ({ status: hasSession() ? 'checking' : 'out', user: null }))

  useEffect(() => {
    const signedOut = () => { markSignedOut(); setSession({ status: 'out', user: null }) }
    window.addEventListener('snarp:desk-signed-out', signedOut)
    return () => window.removeEventListener('snarp:desk-signed-out', signedOut)
  }, [])

  useEffect(() => {
    if (session.status !== 'checking') return
    api('/auth/me')
      .then((user) => {
        if (user.role === 'admin') setSession({ status: 'in', user })
        else { markSignedOut(); setSession({ status: 'out', user: null }) }
      })
      .catch(() => { markSignedOut(); setSession({ status: 'out', user: null }) })
  }, [session.status])

  const signOut = async () => {
    try { await api('/auth/logout', { method: 'POST' }) } catch {}
    markSignedOut()
    setSession({ status: 'out', user: null })
  }

  if (session.status === 'checking') return <div className="desk-app console desk-wait" aria-busy="true" />
  return (
    <div className="desk-app console">
      <Routes>
        <Route path="/admin/login" element={session.status === 'in' ? <Navigate to="/admin" replace /> : <RedirectToMainLogin />} />
        <Route path="/admin/*" element={session.status === 'in'
          ? <><DeskBar user={session.user} onSignOut={signOut} theme={theme} /><div className="desk-body"><AdminDashboard settings={<DeskSettings user={session.user} />} /></div></>
          : <RedirectToMainLogin />} />
      </Routes>
    </div>
  )
}

export default function AdminApp() {
  return (
    <BrowserRouter>
      <Desk />
    </BrowserRouter>
  )
}
