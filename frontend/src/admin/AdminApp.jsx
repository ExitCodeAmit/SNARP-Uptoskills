import { useEffect, useId, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowSquareOut, Eye, EyeSlash, GearSix, Moon, SignOut, Sun } from '@phosphor-icons/react'
import { api, hasSession, markSignedIn, markSignedOut } from '../api'
import { AdminDashboard } from '../pages/admin'
import DeskSettings from './DeskSettings'
import { CodeField } from './TwoStep'
import { setThemePreference, useApplyTheme } from '../theme'

function DeskLogin({ onSignedIn }) {
  const navigate = useNavigate()
  const codeId = useId()
  const [form, setForm] = useState({ email: '', password: '' })
  const [show, setShow] = useState(false)
  const [state, setState] = useState({ busy: false, error: '' })
  const [step, setStep] = useState({ name: 'password' })
  const [code, setCode] = useState('')
  const [useBackup, setUseBackup] = useState(false)

  const finish = (session) => {
    markSignedIn()
    onSignedIn(session.user)
    navigate('/admin', { replace: true })
  }

  const restart = (error = '') => {
    setStep({ name: 'password' })
    setCode('')
    setUseBackup(false)
    setState({ busy: false, error })
  }

  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '' })
    try {
      const result = await api('/admin/login', { method: 'POST', body: form })
      if (result.twoFactor === 'off') return finish(result)
      setForm((current) => ({ ...current, password: '' }))
      setCode('')
      setStep({ name: 'verify', ticket: result.ticket })
      setState({ busy: false, error: '' })
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }

  const verify = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '' })
    try {
      const session = await api('/admin/login/verify', { method: 'POST', body: { ticket: step.ticket, code } })
      if (session.backupCodesLeft != null && session.backupCodesLeft <= 3) setStep({ name: 'low', session })
      else finish(session)
      setState({ busy: false, error: '' })
    } catch (err) {
      if (err.code === 'ticket_expired') restart(err.message)
      else setState({ busy: false, error: err.message })
    }
  }

  const codeReady = useBackup ? code.replace(/[\s-]/g, '').length === 10 : /^\d{6}$/.test(code.replace(/\s/g, ''))

  let panel
  if (step.name === 'verify') {
    panel = (
      <form className="desk-login-form" onSubmit={verify} noValidate>
        <h1>Two-step sign-in</h1>
        <p className="desk-login-note">{useBackup ? 'Enter one of the backup codes you saved. Each one works once.' : 'Open your authenticator app and enter the code for SNARP.'}</p>
        <CodeField id={codeId} value={code} onChange={setCode} backup={useBackup} error={state.error} />
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <button type="submit" className="btn btn-primary desk-login-submit" disabled={state.busy || !codeReady}>
          {state.busy ? 'Checking…' : 'Verify'}
        </button>
        <div className="desk-login-links">
          <button type="button" className="desk-login-back" onClick={() => { setUseBackup(!useBackup); setCode(''); setState({ busy: false, error: '' }) }}>
            {useBackup ? 'Use authenticator app' : 'Use a backup code'}
          </button>
          <button type="button" className="desk-login-back" onClick={() => restart()}>Start over</button>
        </div>
      </form>
    )
  } else if (step.name === 'low') {
    panel = (
      <div className="desk-login-form">
        <h1>Backup codes running low</h1>
        <p className="desk-login-note">{`You have ${step.session.backupCodesLeft} backup ${step.session.backupCodesLeft === 1 ? 'code' : 'codes'} left. Make new ones from Settings in the desk bar.`}</p>
        <button type="button" className="btn btn-primary desk-login-submit" onClick={() => finish(step.session)}>Open the desk</button>
      </div>
    )
  } else {
    panel = (
      <form className="desk-login-form" onSubmit={submit} noValidate>
        <h1>Sign in to the desk</h1>
        <p className="desk-login-note">Restricted to the Super Admin. If two-step sign-in is on, you will also need a code from your authenticator app. Sign-ins are recorded in the audit log.</p>
        <div className="field">
          <label htmlFor="desk-email">Email</label>
          <input id="desk-email" type="email" autoComplete="username" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={!!state.error} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="desk-password">Password</label>
          <div className="desk-password">
            <input id="desk-password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} aria-invalid={!!state.error} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeSlash size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <button type="submit" className="btn btn-primary desk-login-submit" disabled={state.busy || !form.email || !form.password}>
          {state.busy ? 'Checking…' : 'Continue'}
        </button>
        <a className="desk-login-back" href="/">Back to SNARP</a>
      </form>
    )
  }

  return (
    <main className="desk-login">
      <section className="desk-login-copy" aria-hidden="true">
        <p className="desk-login-mark">SNARP <span>Editor&apos;s desk</span></p>
        <p className="desk-login-line">Every paper that reaches the public shelf crosses this desk first.</p>
        <ol className="desk-login-steps">
          <li><span>i</span> Submitted</li>
          <li><span>ii</span> Read by a moderator</li>
          <li><span>iii</span> Approved or returned</li>
          <li><span>iv</span> Published</li>
        </ol>
      </section>
      {panel}
    </main>
  )
}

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
        <Route path="/admin/login" element={session.status === 'in' ? <Navigate to="/admin" replace /> : <DeskLogin onSignedIn={(user) => setSession({ status: 'in', user })} />} />
        <Route path="/admin/*" element={session.status === 'in'
          ? <><DeskBar user={session.user} onSignOut={signOut} theme={theme} /><div className="desk-body"><AdminDashboard settings={<DeskSettings user={session.user} />} /></div></>
          : <Navigate to="/admin/login" replace />} />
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
