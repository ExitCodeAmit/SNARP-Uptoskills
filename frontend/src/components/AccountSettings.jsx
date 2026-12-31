import { useEffect, useState } from 'react'
import { Desktop, DeviceMobile, Feather, Moon, SignOut, Sun, TextAa } from '@phosphor-icons/react'
import { api } from '../api'
import { timeAgo } from '../format'
import { passwordProblem } from '../password'
import { applyUiColors, contrastRatio, readUiColors, saveUiColors, TEXT_SIZES, useDisplay, useTheme, useUiColors } from '../theme'
import ColorField from './ColorField'
import PasswordMeter from './PasswordMeter'

const THEME_OPTIONS = [
  { value: 'ivory', label: 'Ivory', icon: Feather },
  { value: 'system', label: 'System', icon: Desktop },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const PROFILE_COLORS = [
  { value: 'navy', label: 'Navy' },
  { value: 'green', label: 'Green' },
  { value: 'purple', label: 'Purple' },
  { value: 'maroon', label: 'Maroon' },
  { value: 'charcoal', label: 'Charcoal' },
]

const UI_FIELDS = [
  { key: 'primary', label: 'Primary button', fallback: '#1f4e5f' },
  { key: 'primaryHover', label: 'Primary hover', fallback: '#173d4b' },
  { key: 'secondary', label: 'Secondary button', fallback: '#fffefb' },
  { key: 'secondaryText', label: 'Secondary text', fallback: '#17191c' },
  { key: 'heading', label: 'Headings', fallback: '#17191c' },
]

const UI_PRESETS = [
  { name: 'Petrol', colors: {} },
  { name: 'Ink', colors: { primary: '#17191c', primaryHover: '#2c3035' } },
  { name: 'Forest', colors: { primary: '#1f5c45', primaryHover: '#174a37', heading: '#1f3d31' } },
  { name: 'Oxblood', colors: { primary: '#7a2632', primaryHover: '#621e28', heading: '#4a1c23' } },
  { name: 'Cobalt', colors: { primary: '#2949a8', primaryHover: '#203a87', heading: '#1d2c5c' } },
  { name: 'Brass', colors: { primary: '#8c5f22', primaryHover: '#734d1b', secondary: '#f4ead9', secondaryText: '#5a3d14' } },
]

const sameColors = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function uiWarning(key, colors) {
  if (key === 'heading' && colors.heading && contrastRatio(colors.heading, '#f6f4ef') < 3) return 'Low contrast'
  if (key === 'secondaryText' && colors.secondaryText && contrastRatio(colors.secondaryText, colors.secondary ?? '#fffefb') < 4.5) return 'Low contrast'
  return ''
}

const TEXT_SIZE_LABELS = { small: 'Small', default: 'Default', large: 'Large' }

export function ThemeSection() {
  const theme = useTheme()
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Theme</h2>
        <p>On this device.</p>
      </div>
      <div className="settings-fields">
        <div className="theme-options" role="radiogroup" aria-label="Theme">
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <button key={value} type="button" role="radio" aria-checked={theme.preference === value}
              className={`theme-option ${theme.preference === value ? 'active' : ''}`} onClick={() => theme.setPreference(value)}>
              <span className={`theme-swatch theme-swatch-${value}`} aria-hidden="true"><i /><i /><i /></span>
              <span><Icon size={16} /> {label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

export function ProfileColorSection({ user }) {
  const [color, setColor] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!user?.id) return
    let live = true
    api(`/users/${user.id}`).then((data) => { if (live) setColor(data.profile_theme || 'navy') }).catch(() => { if (live) setColor('navy') })
    return () => { live = false }
  }, [user?.id])
  const choose = async (next) => {
    const previous = color
    setColor(next)
    setError('')
    try { await api('/me/profile-theme', { method: 'PUT', body: { theme: next } }) }
    catch (err) { setColor(previous); setError(err.message) }
  }
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Profile colour</h2>
      </div>
      <div className="settings-fields">
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="profile-colors" role="radiogroup" aria-label="Profile colour">
          {PROFILE_COLORS.map(({ value, label }) => (
            <button key={value} type="button" role="radio" aria-checked={color === value} disabled={!color}
              className={`profile-color ${color === value ? 'active' : ''}`} onClick={() => choose(value)}>
              <span className={`pv-theme-${value} profile-color-chip`} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

export function ButtonColorsSection() {
  const saved = useUiColors()
  const [draft, setDraft] = useState(null)
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const current = draft ?? saved
  const dirty = draft !== null && !sameColors(draft, saved)

  useEffect(() => () => applyUiColors(readUiColors()), [])

  const update = (next) => {
    const clean = Object.fromEntries(Object.entries(next).filter(([, value]) => value))
    setDraft(clean)
    setState({ busy: false, error: '', done: '' })
    applyUiColors(clean)
  }
  const persist = async (colors, done) => {
    setState({ busy: true, error: '', done: '' })
    try {
      const result = await api('/me/customization', { method: 'PUT', body: { ui_colors: colors } })
      saveUiColors(result.ui_colors)
      applyUiColors(result.ui_colors)
      setDraft(null)
      setState({ busy: false, error: '', done })
    } catch (err) {
      setState({ busy: false, error: err.message, done: '' })
    }
  }
  const cancel = () => {
    setDraft(null)
    applyUiColors(saved)
    setState({ busy: false, error: '', done: '' })
  }

  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Button and heading colours</h2>
        <p>All pages.</p>
      </div>
      <div className="settings-fields">
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <div className="ui-presets" role="group" aria-label="Presets">
          {UI_PRESETS.map((preset) => (
            <button key={preset.name} type="button" className={`ui-preset ${sameColors(preset.colors, current) ? 'active' : ''}`} onClick={() => update(preset.colors)}>
              <span className="ui-preset-chip" style={{ background: preset.colors.primary ?? UI_FIELDS[0].fallback }} aria-hidden="true" />
              {preset.name}
            </button>
          ))}
        </div>
        <div className="ui-color-grid">
          {UI_FIELDS.map(({ key, label, fallback }) => (
            <ColorField key={key} label={label} value={current[key]} fallback={fallback} warning={uiWarning(key, current)}
              onChange={(color) => update({ ...current, [key]: color })} />
          ))}
        </div>
        <div className="ui-color-sample" aria-hidden="true">
          <strong className="ui-sample-heading">Heading</strong>
          <span className="btn btn-primary">Primary</span>
          <span className="btn btn-secondary">Secondary</span>
        </div>
        <div className="settings-actions ui-color-actions">
          <button type="button" className="btn btn-ghost" onClick={() => update({})} disabled={state.busy || !Object.keys(current).length}>Reset to default</button>
          <button type="button" className="btn btn-ghost" onClick={cancel} disabled={state.busy || !dirty}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => persist(current, 'Saved')} disabled={state.busy || !dirty}>{state.busy ? 'Saving…' : 'Save changes'}</button>
          {state.done && <span className="ui-color-done" role="status">{state.done}</span>}
        </div>
      </div>
    </section>
  )
}

export function DisplaySection() {
  const { text, motion, setDisplay } = useDisplay()
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Display</h2>
        <p>On this device.</p>
      </div>
      <div className="settings-fields">
        <div className="switch-row settings-row">
          <span><strong id="text-size-label">Text size</strong></span>
          <div className="papers-tabs settings-segment" role="radiogroup" aria-labelledby="text-size-label">
            {TEXT_SIZES.map((size) => (
              <button key={size} type="button" role="radio" aria-checked={text === size} className={text === size ? 'active' : ''} onClick={() => setDisplay({ text: size })}>
                <TextAa size={size === 'small' ? 13 : size === 'large' ? 19 : 16} /> {TEXT_SIZE_LABELS[size]}
              </button>
            ))}
          </div>
        </div>
        <label className="switch-row">
          <span><strong>Reduce motion</strong><small>Fewer animations</small></span>
          <input type="checkbox" role="switch" className="switch" checked={motion === 'reduce'} onChange={(e) => setDisplay({ motion: e.target.checked ? 'reduce' : 'full' })} />
        </label>
      </div>
    </section>
  )
}

export function SessionsSection() {
  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = () => api('/auth/sessions').then(setSessions).catch((err) => setError(err.message))
  useEffect(() => { load() }, [])

  const revoke = async (id) => {
    setBusy(id ?? 'others')
    setError('')
    try {
      await api(id ? `/auth/sessions/${id}` : '/auth/sessions', { method: 'DELETE' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const others = sessions?.filter((session) => !session.current).length ?? 0
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Devices</h2>
        <p>Sign out of any you don't recognise.</p>
      </div>
      <div className="settings-fields">
        {error && <p className="alert" role="alert">{error}</p>}
        {!sessions ? <p className="muted">Loading…</p> : (
          <ul className="session-list">
            {sessions.map((session) => {
              const mobile = /Android|iOS/.test(session.device)
              return (
                <li key={session.id}>
                  <span className="session-icon">{mobile ? <DeviceMobile size={18} /> : <Desktop size={18} />}</span>
                  <div className="session-info">
                    <strong>{session.device}{session.current && <span className="session-current">This device</span>}</strong>
                    <span>
                      Signed in {timeAgo(session.created_at)}
                      {!session.current && <> · active {timeAgo(session.last_seen_at)}</>}
                      {!session.remember && <> · ends when the browser closes</>}
                    </span>
                  </div>
                  {!session.current && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => revoke(session.id)}>
                      {busy === session.id ? 'Signing out…' : 'Sign out'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {others > 0 && (
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => revoke(null)}>
              <SignOut size={16} /> {busy === 'others' ? 'Signing out…' : `Sign out of ${others} other device${others === 1 ? '' : 's'}`}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export function PasswordSection({ user }) {
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [passwordState, setPasswordState] = useState({ saving: false, error: '', done: false })

  const changePassword = async (event) => {
    event.preventDefault()
    if (passwords.next !== passwords.confirm) {
      setPasswordState({ saving: false, error: 'New passwords do not match', done: false })
      return
    }
    const weakness = passwordProblem(passwords.next, { email: user.email, name: user.name })
    if (weakness) {
      setPasswordState({ saving: false, error: weakness, done: false })
      return
    }
    setPasswordState({ saving: true, error: '', done: false })
    try {
      await api('/auth/me/password', { method: 'PUT', body: { currentPassword: passwords.current, newPassword: passwords.next } })
      setPasswords({ current: '', next: '', confirm: '' })
      setPasswordState({ saving: false, error: '', done: true })
    } catch (err) {
      setPasswordState({ saving: false, error: err.message, done: false })
    }
  }

  return (
    <form className="panel settings-section" onSubmit={changePassword}>
      <div className="settings-section-head">
        <h2>Password</h2>
        <p>Signs you out on other devices.</p>
      </div>
      <div className="settings-fields">
        {passwordState.done && <p className="notice" role="status">Password changed.</p>}
        {passwordState.error && <p className="alert" role="alert">{passwordState.error}</p>}
        <div className="field">
          <label htmlFor="s-current-password">Current password</label>
          <input id="s-current-password" type="password" autoComplete="current-password" required value={passwords.current}
            onChange={(e) => setPasswords((current) => ({ ...current, current: e.target.value }))} />
        </div>
        <div className="form-row">
          <div className="field">
            <label htmlFor="s-new-password">New password</label>
            <input id="s-new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={passwords.next}
              onChange={(e) => setPasswords((current) => ({ ...current, next: e.target.value }))} />
            <PasswordMeter password={passwords.next} context={{ email: user.email, name: user.name }} />
          </div>
          <div className="field">
            <label htmlFor="s-confirm-password">Confirm new password</label>
            <input id="s-confirm-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={passwords.confirm}
              onChange={(e) => setPasswords((current) => ({ ...current, confirm: e.target.value }))} />
          </div>
        </div>
        <div className="form-actions settings-save">
          <button className="btn btn-primary" disabled={passwordState.saving}>{passwordState.saving ? 'Changing…' : 'Change password'}</button>
        </div>
      </div>
    </form>
  )
}
