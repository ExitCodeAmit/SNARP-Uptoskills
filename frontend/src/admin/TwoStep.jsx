import { useEffect, useId, useState } from 'react'
import { Copy, DownloadSimple } from '@phosphor-icons/react'
import { api } from '../api'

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

export function CodeField({ id, value, onChange, backup, error, focus = true }) {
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

export function TwoStepSection() {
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

  useEffect(() => { load() }, [])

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
    <section className="panel settings-section" id="two-step" aria-labelledby={`${codeId}-title`}>
      <div className="settings-section-head">
        <h2 id={`${codeId}-title`}>Two-step sign-in</h2>
        <p>{mode === 'setup' ? 'Scan the code, then confirm.' : mode === 'disable' ? 'Confirm it is you.' : 'A code from your phone on top of your password.'}</p>
      </div>
      <form className="settings-fields desk-two-step" onSubmit={submit}>
        {body}
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        {on && mode === 'view' && <p className="muted-sm">Lost your phone and your codes? A server admin can run <code>npm run reset-admin-2fa -- &lt;email&gt;</code></p>}
        {(editing || mode === 'codes') && (
          <div className="form-actions">
            {editing
              ? <button type="button" className="btn btn-ghost" onClick={() => go('view')} disabled={state.busy}>Cancel</button>
              : <button type="button" className="btn btn-primary" onClick={() => go('view')}>I have saved them</button>}
            {editing && <button type="submit" className={`btn ${mode === 'disable' ? 'btn-danger' : 'btn-primary'}`} disabled={state.busy || !ready}>{state.busy ? 'Working…' : submitLabel}</button>}
          </div>
        )}
      </form>
    </section>
  )
}
