import { useEffect, useId, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowSquareOut, Copy, DownloadSimple, Eye, EyeSlash, Moon, ShieldCheck, SignOut, Sun } from '@phosphor-icons/react'
import { api, hasSession, markSignedIn, markSignedOut } from '../api'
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

function CodeField({ id, value, onChange, backup, error, focus = true }) {
  return (
    <div className="field">
      <label htmlFor={id}>{backup ? 'Backup code' : '6-digit code'}</label>
      <input id={id} className="desk-code-input" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error}
        inputMode={backup ? 'text' : 'numeric'} autoComplete="one-time-code" maxLength={backup ? 12 : 7}
        placeholder={backup ? 'xxxxx-xxxxx' : '000000'} spellCheck={false} autoFocus={focus} />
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
        <p className="desk-login-note">{`You have ${step.session.backupCodesLeft} backup ${step.session.backupCodesLeft === 1 ? 'code' : 'codes'} left. Make new ones from Security in the desk bar.`}</p>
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

function SetupKey({ secret, url }) {
  return (
    <div className="desk-setup">
      <QrCode value={url} />
      <div className="desk-setup-key">
        <span>Can&apos;t scan? Enter this key</span>
        <code>{secret.match(/.{1,4}/g).join(' ')}</code>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(secret)}><Copy size={14} /> Copy key</button>
      </div>
    </div>
  )
}

const formatDay = (value) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function DeskSecurity({ onClose }) {
  const ref = useRef(null)
  const codeId = useId()
  const passwordId = useId()
  const [info, setInfo] = useState(null)
  const [mode, setMode] = useState('view')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [useBackup, setUseBackup] = useState(false)
  const [setup, setSetup] = useState(null)
  const [codes, setCodes] = useState(null)
  const [state, setState] = useState({ busy: false, error: '' })

  const load = () => api('/admin/2fa').then(setInfo).catch((err) => setState({ busy: false, error: err.message }))

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    load()
    return () => { if (dialog?.open) dialog.close() }
  }, [])

  const go = (next) => {
    setMode(next)
    setCode('')
    setPassword('')
    setUseBackup(false)
    setState({ busy: false, error: '' })
  }

  const run = async (work) => {
    setState({ busy: true, error: '' })
    try {
      await work()
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }

  const startSetup = () => run(async () => {
    setSetup(await api('/admin/2fa/setup', { method: 'POST' }))
    go('setup')
  })

  const submit = (e) => {
    e.preventDefault()
    if (mode === 'setup') {
      return run(async () => {
        const result = await api('/admin/2fa/enable', { method: 'POST', body: { code } })
        setCodes(result.backupCodes)
        setSetup(null)
        await load()
        go('codes')
      })
    }
    if (mode === 'disable') {
      return run(async () => {
        await api('/admin/2fa/disable', { method: 'POST', body: { password, code } })
        setCodes(null)
        await load()
        go('view')
      })
    }
    if (mode === 'backup') {
      return run(async () => {
        const result = await api('/admin/2fa/backup-codes', { method: 'POST', body: { code } })
        setCodes(result.backupCodes)
        await load()
        go('codes')
      })
    }
  }

  const on = Boolean(info?.enabled_at)
  const codeReady = useBackup ? code.replace(/[\s-]/g, '').length === 10 : /^\d{6}$/.test(code.replace(/\s/g, ''))
  const ready = mode === 'disable' ? codeReady && password.length > 0 : codeReady
  const submitLabel = { setup: 'Turn on', disable: 'Turn off', backup: 'Make new backup codes' }[mode]

  let body
  if (mode === 'setup' && setup) {
    body = (
      <>
        <p className="muted-sm">Scan this with an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy, then enter the code it shows.</p>
        <SetupKey secret={setup.secret} url={setup.otpauthUrl} />
        <CodeField id={codeId} value={code} onChange={setCode} error={state.error} />
      </>
    )
  } else if (mode === 'codes') {
    body = (
      <>
        <p className="muted-sm">Two-step sign-in is on. If you lose your phone, each of these codes lets you in once. Save them now: they will not be shown again. Other desk sessions were signed out.</p>
        <BackupCodes codes={codes} />
      </>
    )
  } else if (mode === 'disable') {
    body = (
      <>
        <p className="muted-sm">The desk will then ask only for your password. Confirm with your password and a code.</p>
        <div className="field">
          <label htmlFor={passwordId}>Password</label>
          <input id={passwordId} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!state.error} autoFocus />
        </div>
        <CodeField id={codeId} value={code} onChange={setCode} backup={useBackup} error={state.error} focus={false} />
        <button type="button" className="desk-login-back" onClick={() => { setUseBackup(!useBackup); setCode('') }}>
          {useBackup ? 'Use authenticator app' : 'Use a backup code'}
        </button>
      </>
    )
  } else if (mode === 'backup') {
    body = (
      <>
        <p className="muted-sm">Making new backup codes cancels the old ones. Enter the current code from your authenticator app to continue.</p>
        <CodeField id={codeId} value={code} onChange={setCode} error={state.error} />
      </>
    )
  } else if (info) {
    body = (
      <>
        <dl className="desk-security-facts">
          <div><dt>Status</dt><dd>{on ? `On since ${formatDay(info.enabled_at)}` : 'Off'}</dd></div>
          {on && <div><dt>Backup codes left</dt><dd>{info.backup_codes_left} of 10</dd></div>}
        </dl>
        <p className="muted-sm">
          {on
            ? 'Signing in to the desk needs your password and a code from your authenticator app.'
            : 'Signing in to the desk needs only your password. Turning this on adds a code from an authenticator app, so a stolen password alone cannot open the desk.'}
        </p>
        <div className="desk-security-actions">
          {on ? (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go('backup')}>Make new backup codes</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go('disable')}>Turn off</button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={startSetup} disabled={state.busy}>{state.busy ? 'Working…' : 'Turn on'}</button>
          )}
        </div>
      </>
    )
  }

  const editing = mode === 'setup' || mode === 'disable' || mode === 'backup'
  return (
    <dialog ref={ref} className="console-dialog desk-security" aria-labelledby={`${codeId}-title`} onCancel={(e) => { e.preventDefault(); if (!state.busy) onClose() }}>
      <form onSubmit={submit}>
        <h2 id={`${codeId}-title`}>{mode === 'setup' ? 'Turn on two-step sign-in' : mode === 'disable' ? 'Turn off two-step sign-in' : 'Two-step sign-in'}</h2>
        {body}
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        {on && mode === 'view' && <p className="muted-sm">Lost your phone and your codes? A server admin can run <code>npm run reset-admin-2fa -- &lt;email&gt;</code></p>}
        <div className="console-dialog-actions">
          {editing
            ? <button type="button" className="btn btn-ghost" onClick={() => go('view')} disabled={state.busy}>Back</button>
            : <button type="button" className="btn btn-ghost" onClick={onClose} disabled={state.busy}>{mode === 'codes' ? 'I have saved them' : 'Close'}</button>}
          {editing && <button type="submit" className={`btn ${mode === 'disable' ? 'btn-danger' : 'btn-primary'}`} disabled={state.busy || !ready}>{state.busy ? 'Working…' : submitLabel}</button>}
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
