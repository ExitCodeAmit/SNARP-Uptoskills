import { useEffect, useState } from 'react'
import { Check, Desktop, DeviceMobile, Eye, EyeSlash, Feather, Moon, SignOut, Sun, TextAa } from '@phosphor-icons/react'
import ProgressButton from './ProgressButton'
import { api } from '../api'
import { timeAgo } from '../format'
import { passwordProblem } from '../password'
import { applyUiColors, contrastRatio, readUiColors, saveUiColors, TEXT_SIZES, useDisplay, useTheme, useUiColors } from '../theme'
import ColorField from './ColorField'
import PasswordMeter from './PasswordMeter'
import SavedToast from './SavedToast'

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
  const choose = (value) => {
    if (value === theme.preference) return
    theme.setPreference(value)
  }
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
              className={`theme-option ${theme.preference === value ? 'active' : ''}`} onClick={() => choose(value)}>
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
      setState((prev) => ({ busy: false, error: '', done, saves: (prev.saves ?? 0) + (done === 'Saved' ? 1 : 0) }))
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
          <ProgressButton type="button" className="btn btn-primary" onClick={() => persist(current, 'Saved')} busy={state.busy} done={state.saves} doneLabel="Saved" disabled={!dirty}>Save changes</ProgressButton>
          {state.done && <span className="ui-color-done" role="status">{state.done}</span>}
        </div>
      </div>
    </section>
  )
}

export function DisplaySection() {
  const { text, motion, setDisplay } = useDisplay()
  const [motionSavedCount, setMotionSavedCount] = useState(0)
  const change = (next) => {
    const motionChanged = Object.prototype.hasOwnProperty.call(next, 'motion')
      && next.motion !== motion
    setDisplay(next)
    if (motionChanged) setMotionSavedCount((count) => count + 1)
  }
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
              <button key={size} type="button" role="radio" aria-checked={text === size} className={text === size ? 'active' : ''} onClick={() => { if (size !== text) change({ text: size }) }}>
                <TextAa size={size === 'small' ? 13 : size === 'large' ? 19 : 16} /> {TEXT_SIZE_LABELS[size]}
              </button>
            ))}
          </div>
        </div>
        <label className="switch-row">
          <span><strong>Reduce motion</strong><small>Fewer animations</small></span>
          <input type="checkbox" role="switch" className="switch" checked={motion === 'reduce'} onChange={(e) => change({ motion: e.target.checked ? 'reduce' : 'full' })} />
        </label>
      </div>
      {motionSavedCount > 0 && <SavedToast key={motionSavedCount} />}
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
  const [visiblePasswords, setVisiblePasswords] = useState({ current: false, next: false, confirm: false })
  const [passwordState, setPasswordState] = useState({ saving: false, error: '', done: false })

  const togglePasswordVisibility = (field) => {
    setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }))
  }

  const weakness = passwords.next ? passwordProblem(passwords.next, { email: user.email, name: user.name }) : null
  const mismatch = passwords.confirm && passwords.next !== passwords.confirm
  const valid = !!passwords.current && !!passwords.next && !weakness && passwords.next === passwords.confirm

  useEffect(() => {
    if (!passwordState.done) return undefined
    const timer = setTimeout(() => setPasswordState((current) => ({ ...current, done: false })), 3000)
    return () => clearTimeout(timer)
  }, [passwordState.done])

  const setPassword = (field, value) => {
    setPasswords((current) => ({ ...current, [field]: value }))
    setPasswordState((current) => ({ ...current, error: '', done: false }))
  }

  const changePassword = async (event) => {
    event.preventDefault()
    if (passwordState.saving || !valid) return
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
        <div className="field password">
          <label htmlFor="s-current-password">Current password</label>
          <input id="s-current-password" type={visiblePasswords.current ? 'text' : 'password'} autoComplete="current-password" required value={passwords.current}
            onChange={(e) => setPassword('current', e.target.value)} />
          <button type="button" className="icon-btn" aria-label={visiblePasswords.current ? 'Hide current password' : 'Show current password'} aria-pressed={visiblePasswords.current} onClick={() => togglePasswordVisibility('current')}>
            {visiblePasswords.current ? <EyeSlash size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div className="form-row">
          <div className="field password">
            <label htmlFor="s-new-password">New password</label>
            <input id="s-new-password" type={visiblePasswords.next ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} value={passwords.next}
              onChange={(e) => setPassword('next', e.target.value)} aria-invalid={!!weakness} aria-describedby={weakness ? 's-new-password-error' : undefined} />
            <button type="button" className="icon-btn" aria-label={visiblePasswords.next ? 'Hide new password' : 'Show new password'} aria-pressed={visiblePasswords.next} onClick={() => togglePasswordVisibility('next')}>
              {visiblePasswords.next ? <EyeSlash size={17} /> : <Eye size={17} />}
            </button>
            <PasswordMeter password={passwords.next} context={{ email: user.email, name: user.name }} />
            {weakness && <p className="field-error" id="s-new-password-error">{weakness}</p>}
          </div>
          <div className="field password">
            <label htmlFor="s-confirm-password">Confirm new password</label>
            <input id="s-confirm-password" type={visiblePasswords.confirm ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} value={passwords.confirm}
              onChange={(e) => setPassword('confirm', e.target.value)} aria-invalid={!!mismatch} aria-describedby={mismatch ? 's-confirm-password-error' : undefined} />
            <button type="button" className="icon-btn" aria-label={visiblePasswords.confirm ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={visiblePasswords.confirm} onClick={() => togglePasswordVisibility('confirm')}>
              {visiblePasswords.confirm ? <EyeSlash size={17} /> : <Eye size={17} />}
            </button>
            {mismatch && <p className="field-error" id="s-confirm-password-error" role="alert">Passwords do not match</p>}
          </div>
        </div>
        {passwordState.error && <p className="alert" role="alert">{passwordState.error}</p>}
        <div className="form-actions settings-save toast-actions">
          <span className="settings-toast-anchor">
            <span role="status">{passwordState.done && <span className="save-toast settings-toast"><Check size={16} weight="bold" /> Password changed</span>}</span>
            <button className="btn btn-primary" disabled={passwordState.saving || !valid}>{passwordState.saving ? 'Changing…' : 'Change password'}</button>
          </span>
        </div>
      </div>
    </form>
  )
}
