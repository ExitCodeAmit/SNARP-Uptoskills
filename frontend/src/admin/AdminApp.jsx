import { useEffect, useId, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowSquareOut, Copy, DownloadSimple, Eye, EyeSlash, Moon, ShieldCheck, SignOut, Sun } from '@phosphor-icons/react'
import { api, clearAdminToken, getAdminToken, saveAdminToken } from '../api'
import { AdminDashboard } from '../pages/admin'
import { setThemePreference, useApplyTheme } from '../theme'

const copyText = (text) => navigator.clipboard?.writeText(text).catch(() => {})

function QrCode({ value }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    import('qrcode')
      .then(({ toDataURL }) => toDataURL(value, { margin: 1, width: 192, errorCorrectionLevel: 'M' }))
      .then((url) => { if (live) setSrc(url) })
      .catch(() => {})
    return () => { live = false }
  }, [value])
  return <div className="desk-qr">{src ? <img src={src} width={192} height={192} alt="QR code for your authenticator app" /> : null}</div>
}

function CodeField({ id, value, onChange, backup, error }) {
  return (
    <div className="field">
      <label htmlFor={id}>{backup ? 'Backup code' : '6-digit code'}</label>
      <input id={id} className="desk-code-input" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error}
        inputMode={backup ? 'text' : 'numeric'} autoComplete="one-time-code" maxLength={backup ? 12 : 7}
        placeholder={backup ? 'xxxxx-xxxxx' : '000000'} spellCheck={false} autoFocus />
    </div>
  )
}

export function BackupCodes({ codes }) {
  const [copied, setCopied] = useState(false)
  const text = codes.join('\n')
  const download = () => {
    const url = URL.createObjectURL(new Blob([`SNARP admin backup codes\nEach code works once.\n\n${text}\n`], { type: 'text/plain' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: 'snarp-admin-backup-codes.txt' })
    link.click()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="desk-backup">
      <ol className="desk-backup-list">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ol>
      <div className="desk-backup-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { copyText(text); setCopied(true) }}><Copy size={15} /> {copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={download}><DownloadSimple size={15} /> Download</button>
      </div>
    </div>
  )
}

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
    saveAdminToken(session.token)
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
      setForm((current) => ({ ...current, password: '' }))
      setCode('')
      setStep({ name: result.twoFactor, ticket: result.ticket, secret: result.secret, url: result.otpauthUrl })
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
      if (session.backupCodes) setStep({ name: 'codes', session })
      else if (session.backupCodesLeft != null && session.backupCodesLeft <= 3) setStep({ name: 'low', session })
      else finish(session)
      setState({ busy: false, error: '' })
    } catch (err) {
      if (err.code === 'ticket_expired') restart(err.message)
      else setState({ busy: false, error: err.message })
    }
  }

  const codeReady = useBackup ? code.replace(/[\s-]/g, '').length === 10 : /^\d{6}$/.test(code.replace(/\s/g, ''))

  let panel
  if (step.name === 'setup' || step.name === 'verify') {
    const setup = step.name === 'setup'
    panel = (
      <form className="desk-login-form" onSubmit={verify} noValidate>
        <h1>{setup ? 'Set up two-step sign-in' : 'Two-step sign-in'}</h1>
        {setup ? (
          <>
            <p className="desk-login-note">The desk needs a second step. Scan this with an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy, then enter the code it shows.</p>
            <div className="desk-setup">
              <QrCode value={step.url} />
              <div className="desk-setup-key">
                <span>Can&apos;t scan? Enter this key</span>
                <code>{step.secret.match(/.{1,4}/g).join(' ')}</code>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(step.secret)}><Copy size={14} /> Copy key</button>
              </div>
            </div>
          </>
        ) : (
          <p className="desk-login-note">{useBackup ? 'Enter one of the backup codes you saved. Each one works once.' : 'Open your authenticator app and enter the code for SNARP.'}</p>
        )}
        <CodeField id={codeId} value={code} onChange={setCode} backup={useBackup} error={state.error} />
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <button type="submit" className="btn btn-primary desk-login-submit" disabled={state.busy || !codeReady}>
          {state.busy ? 'Checking…' : setup ? 'Turn on and open the desk' : 'Verify'}
        </button>
        <div className="desk-login-links">
          {!setup && (
            <button type="button" className="desk-login-back" onClick={() => { setUseBackup(!useBackup); setCode(''); setState({ busy: false, error: '' }) }}>
              {useBackup ? 'Use authenticator app' : 'Use a backup code'}
            </button>
          )}
          <button type="button" className="desk-login-back" onClick={() => restart()}>Start over</button>
        </div>
      </form>
    )
  } else if (step.name === 'codes' || step.name === 'low') {
    const fresh = step.name === 'codes'
    panel = (
      <div className="desk-login-form">
        <h1>{fresh ? 'Save your backup codes' : 'Backup codes running low'}</h1>
        <p className="desk-login-note">
          {fresh
            ? 'If you lose your phone, each of these codes lets you in once. Keep them somewhere safe. They will not be shown again.'
            : `You have ${step.session.backupCodesLeft} backup ${step.session.backupCodesLeft === 1 ? 'code' : 'codes'} left. Make new ones from Security in the desk bar.`}
        </p>
        {fresh && <BackupCodes codes={step.session.backupCodes} />}
        <button type="button" className="btn btn-primary desk-login-submit" onClick={() => finish(step.session)}>
          {fresh ? 'I have saved them, open the desk' : 'Open the desk'}
        </button>
      </div>
    )
  } else {
    panel = (
      <form className="desk-login-form" onSubmit={submit} noValidate>
        <h1>Sign in to the desk</h1>
        <p className="desk-login-note">Restricted to the Super Admin. Needs your password and an authenticator code. Sign-ins are recorded in the audit log.</p>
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

function DeskSecurity({ onClose }) {
  const ref = useRef(null)
  const codeId = useId()
  const [info, setInfo] = useState(null)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState(null)
  const [state, setState] = useState({ busy: false, error: '' })

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    api('/admin/2fa').then(setInfo).catch((err) => setState({ busy: false, error: err.message }))
    return () => { if (dialog?.open) dialog.close() }
  }, [])

  const regenerate = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '' })
    try {
      const result = await api('/admin/2fa/backup-codes', { method: 'POST', body: { code } })
      setCodes(result.backupCodes)
      setInfo((current) => ({ ...current, backup_codes_left: result.backupCodes.length }))
      setCode('')
      setState({ busy: false, error: '' })
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }

  return (
    <dialog ref={ref} className="console-dialog desk-security" aria-labelledby={`${codeId}-title`} onCancel={(e) => { e.preventDefault(); if (!state.busy) onClose() }}>
      <form onSubmit={regenerate}>
        <h2 id={`${codeId}-title`}>Two-step sign-in</h2>
        {info && (
          <dl className="desk-security-facts">
            <div><dt>Status</dt><dd>On since {new Date(info.enabled_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>
            <div><dt>Backup codes left</dt><dd>{info.backup_codes_left} of 10</dd></div>
          </dl>
        )}
        {codes ? (
          <>
            <p className="muted-sm">Your old backup codes no longer work. Save these new ones.</p>
            <BackupCodes codes={codes} />
          </>
        ) : (
          <>
            <p className="muted-sm">Making new backup codes cancels the old ones. Enter the current code from your authenticator app to continue.</p>
            <CodeField id={codeId} value={code} onChange={setCode} error={state.error} />
          </>
        )}
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <p className="muted-sm">Lost your phone and your codes? A server admin can run <code>npm run reset-admin-2fa -- &lt;email&gt;</code></p>
        <div className="console-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={state.busy}>{codes ? 'Done' : 'Close'}</button>
          {!codes && <button type="submit" className="btn btn-primary" disabled={state.busy || !/^\d{6}$/.test(code.replace(/\s/g, ''))}>{state.busy ? 'Working…' : 'Make new backup codes'}</button>}
        </div>
      </form>
    </dialog>
  )
}

function DeskBar({ user, onSignOut, theme }) {
  const [security, setSecurity] = useState(false)
  return (
    <header className="desk-bar">
      <a className="desk-bar-mark" href="/admin">SNARP <span>Editor&apos;s desk</span></a>
      <div className="desk-bar-right">
        <button type="button" className="icon-btn" onClick={() => setThemePreference(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
        <span className="desk-bar-user"><strong>{user.name}</strong><small>Super Admin</small></span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSecurity(true)}><ShieldCheck size={15} /> <span>Security</span></button>
        <a className="btn btn-ghost btn-sm" href="/" target="_blank" rel="noreferrer"><ArrowSquareOut size={15} /> <span>Open site</span></a>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}><SignOut size={15} /> <span>Sign out</span></button>
      </div>
      {security && <DeskSecurity onClose={() => setSecurity(false)} />}
    </header>
  )
}

function Desk() {
  const theme = useApplyTheme()
  const [session, setSession] = useState(() => ({ status: getAdminToken() ? 'checking' : 'out', user: null }))

  useEffect(() => {
    const signedOut = () => { clearAdminToken(); setSession({ status: 'out', user: null }) }
    window.addEventListener('snarp:desk-signed-out', signedOut)
    return () => window.removeEventListener('snarp:desk-signed-out', signedOut)
  }, [])

  useEffect(() => {
    if (session.status !== 'checking') return
    api('/auth/me')
      .then((user) => {
        if (user.role === 'admin') setSession({ status: 'in', user })
        else { clearAdminToken(); setSession({ status: 'out', user: null }) }
      })
      .catch(() => { clearAdminToken(); setSession({ status: 'out', user: null }) })
  }, [session.status])

  const signOut = async () => {
    try { await api('/auth/logout', { method: 'POST' }) } catch {}
    clearAdminToken()
    setSession({ status: 'out', user: null })
  }

  if (session.status === 'checking') return <div className="desk-app console desk-wait" aria-busy="true" />
  return (
    <div className="desk-app console">
      <Routes>
        <Route path="/admin/login" element={session.status === 'in' ? <Navigate to="/admin" replace /> : <DeskLogin onSignedIn={(user) => setSession({ status: 'in', user })} />} />
        <Route path="/admin/*" element={session.status === 'in'
          ? <><DeskBar user={session.user} onSignOut={signOut} theme={theme} /><div className="desk-body"><AdminDashboard /></div></>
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
