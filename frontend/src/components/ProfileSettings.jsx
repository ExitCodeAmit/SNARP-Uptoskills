import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowSquareOut, CalendarBlank, Camera, CheckCircle, EnvelopeSimple, LinkSimple, LockSimple, Plus, SealCheck, Trash, WarningCircle } from '@phosphor-icons/react'
import { api } from '../api'
import { Avatar } from './ui'
import TagInput from './TagInput'
import { askConfirm } from './confirm'
import { ROLE_LABEL } from '../format'

const MAX_BIO = 2000
const MAX_LINKS = 5

const fromUser = (user) => ({
  name: user.name ?? '',
  institution: user.institution ?? '',
  department: user.department ?? '',
  bio: user.bio ?? '',
  research_interests: user.research_interests ?? [],
  skills: user.skills ?? [],
  links: (user.links ?? []).map((link) => ({ label: link.label ?? '', url: link.url ?? '' })),
})

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const COMPLETENESS = [
  ['photo', 'Add a profile photo', (user) => Boolean(user.avatar_url)],
  ['institution', 'Add your affiliation', (user) => Boolean(user.institution)],
  ['department', 'Add your department', (user) => Boolean(user.department)],
  ['bio', 'Write a short bio', (user) => Boolean(user.bio)],
  ['interests', 'List your research interests', (user) => (user.research_interests ?? []).length > 0],
  ['skills', 'Add your skills', (user) => (user.skills ?? []).length > 0],
  ['links', 'Add a professional link', (user) => (user.links ?? []).length > 0],
]

export function AccountOverview({ user, onUserUpdate }) {
  const input = useRef(null)
  const [photo, setPhoto] = useState({ busy: false, error: '' })
  const done = COMPLETENESS.filter(([, , check]) => check(user))
  const percent = Math.round((done.length / COMPLETENESS.length) * 100)
  const next = COMPLETENESS.find(([, , check]) => !check(user))
  const since = user.created_at ? new Date(user.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null

  const upload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return setPhoto({ busy: false, error: 'Photo must be 5 MB or smaller' })
    setPhoto({ busy: true, error: '' })
    try {
      const form = new FormData()
      form.append('photo', file)
      const result = await api('/auth/me/photo', { method: 'PUT', body: form })
      onUserUpdate({ ...user, avatar_url: result.avatar_url })
      setPhoto({ busy: false, error: '' })
    } catch (err) {
      setPhoto({ busy: false, error: err.message })
    }
  }

  const remove = async () => {
    if (!(await askConfirm({ title: 'Remove your photo?', message: 'Your initials will show instead.', confirmText: 'Remove' }))) return
    setPhoto({ busy: true, error: '' })
    try {
      await api('/auth/me/photo', { method: 'DELETE' })
      onUserUpdate({ ...user, avatar_url: null })
      setPhoto({ busy: false, error: '' })
    } catch (err) {
      setPhoto({ busy: false, error: err.message })
    }
  }

  return (
    <section className="acct-overview" aria-label="Account overview">
      <div className="acct-identity">
        <div className={`acct-avatar ${photo.busy ? 'is-busy' : ''}`}>
          <Avatar name={user.name} size="xl" src={user.avatar_url} />
          <button type="button" className="acct-avatar-edit" onClick={() => input.current?.click()} disabled={photo.busy}
            aria-label={user.avatar_url ? 'Change photo' : 'Upload photo'} title={user.avatar_url ? 'Change photo' : 'Upload photo'}>
            <Camera size={16} weight="bold" />
          </button>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={upload} />
        </div>
        <div className="acct-who">
          <div className="acct-name-row">
            <h2>{user.name}</h2>
            <span className="acct-role"><SealCheck size={14} weight="fill" /> {ROLE_LABEL[user.role] ?? 'Member'}</span>
          </div>
          <p className="acct-email"><EnvelopeSimple size={15} /> {user.email}</p>
          <div className="acct-meta">
            <span className="acct-status"><i aria-hidden="true" /> Active account</span>
            {since && <span><CalendarBlank size={14} /> Member since {since}</span>}
          </div>
          <div className="acct-photo-actions">
            <button type="button" className="acct-text-btn" onClick={() => input.current?.click()} disabled={photo.busy}>
              {photo.busy ? 'Working…' : user.avatar_url ? 'Change photo' : 'Upload photo'}
            </button>
            {user.avatar_url && <button type="button" className="acct-text-btn is-danger" onClick={remove} disabled={photo.busy}>Remove</button>}
            <small>JPG, PNG, GIF or WebP, up to 5 MB</small>
          </div>
          {photo.error && <p className="acct-inline-error" role="alert"><WarningCircle size={15} /> {photo.error}</p>}
        </div>
      </div>
      <div className="acct-progress">
        <div className="acct-progress-head">
          <strong>Profile strength</strong>
          <span>{percent}%</span>
        </div>
        <div className="acct-progress-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile strength">
          <span style={{ width: `${percent}%` }} />
        </div>
        <p>{next ? <>Next: {next[1]}</> : <><CheckCircle size={14} weight="fill" /> Your profile is complete</>}</p>
        <Link className="acct-view-btn" to={`/users/${user.id}`}>View public profile <ArrowSquareOut size={14} /></Link>
      </div>
    </section>
  )
}

export function ProfileForm({ user, onUserUpdate, onDirtyChange }) {
  const [initial, setInitial] = useState(() => fromUser(user))
  const [form, setForm] = useState(initial)
  const [state, setState] = useState({ saving: false, error: '', field: '', saved: false })
  const dirty = !same(form, initial)

  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    if (!state.saved) return undefined
    const timer = setTimeout(() => setState((current) => ({ ...current, saved: false })), 3000)
    return () => clearTimeout(timer)
  }, [state.saved])

  const set = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    if (state.error || state.saved) setState({ saving: false, error: '', field: '', saved: false })
  }
  const setLink = (index, key, value) => set('links', form.links.map((link, i) => (i === index ? { ...link, [key]: value } : link)))

  const save = async (event) => {
    event?.preventDefault()
    if (!form.name.trim()) return setState({ saving: false, error: 'Your name cannot be empty.', field: 'name', saved: false })
    setState({ saving: true, error: '', field: '', saved: false })
    try {
      const updated = await api('/auth/me', {
        method: 'PUT',
        body: { ...form, links: form.links.filter((link) => link.label.trim() || link.url.trim()) },
      })
      const fresh = fromUser(updated)
      setInitial(fresh)
      setForm(fresh)
      onUserUpdate(updated)
      setState({ saving: false, error: '', field: '', saved: true })
    } catch (err) {
      setState({ saving: false, error: err.message, field: err.field ?? '', saved: false })
    }
  }

  const discard = () => {
    setForm(initial)
    setState({ saving: false, error: '', field: '', saved: false })
  }

  const invalid = (field) => state.field === field

  return (
    <form className="acct-form" onSubmit={save} noValidate>
      <section className="acct-card">
        <header className="acct-card-head">
          <h3>Personal information</h3>
          <p>How you appear to other researchers.</p>
        </header>
        <div className="acct-card-body acct-grid">
          <div className={`acct-field ${invalid('name') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-name">Full name</label>
            <input id="acct-name" maxLength={100} value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" aria-invalid={invalid('name')} />
          </div>
          <div className="acct-field">
            <label htmlFor="acct-email">Email address</label>
            <div className="acct-locked">
              <input id="acct-email" value={user.email} readOnly aria-describedby="acct-email-hint" />
              <LockSimple size={15} aria-hidden="true" />
            </div>
            <small id="acct-email-hint">Used to sign in. It can't be changed here.</small>
          </div>
          <div className={`acct-field ${invalid('institution') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-institution">Affiliation</label>
            <input id="acct-institution" maxLength={200} value={form.institution} onChange={(e) => set('institution', e.target.value)} placeholder="University or organisation" autoComplete="organization" />
          </div>
          <div className={`acct-field ${invalid('department') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-department">Department</label>
            <input id="acct-department" maxLength={160} value={form.department} onChange={(e) => set('department', e.target.value)} placeholder="Department or faculty" />
          </div>
        </div>
      </section>

      <section className="acct-card">
        <header className="acct-card-head">
          <h3>About you</h3>
          <p>A short introduction shown on your profile.</p>
        </header>
        <div className="acct-card-body">
          <div className={`acct-field ${invalid('bio') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-bio">Bio</label>
            <textarea id="acct-bio" rows={4} maxLength={MAX_BIO} value={form.bio} onChange={(e) => set('bio', e.target.value)} placeholder="What you research, study or build" />
            <small className="acct-count">{form.bio.length}/{MAX_BIO}</small>
          </div>
        </div>
      </section>

      <section className="acct-card">
        <header className="acct-card-head">
          <h3>Expertise</h3>
          <p>Helps people with shared interests find you. Press Enter or comma to add.</p>
        </header>
        <div className="acct-card-body acct-grid">
          <div className={`acct-field ${invalid('research_interests') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-interests">Research interests</label>
            <TagInput id="acct-interests" value={form.research_interests} onChange={(value) => set('research_interests', value)} max={20} maxLength={80} placeholder="AI, education, biology" describedBy="acct-interests-hint" invalid={invalid('research_interests')} />
            <small id="acct-interests-hint">{form.research_interests.length}/20</small>
          </div>
          <div className={`acct-field ${invalid('skills') ? 'is-invalid' : ''}`}>
            <label htmlFor="acct-skills">Skills</label>
            <TagInput id="acct-skills" value={form.skills} onChange={(value) => set('skills', value)} max={30} maxLength={60} placeholder="Data analysis, literature review" describedBy="acct-skills-hint" invalid={invalid('skills')} />
            <small id="acct-skills-hint">{form.skills.length}/30</small>
          </div>
        </div>
      </section>

      <section className="acct-card">
        <header className="acct-card-head">
          <h3>Links</h3>
          <p>Website, ORCID, GitHub or portfolio. HTTPS only.</p>
        </header>
        <div className={`acct-card-body ${invalid('links') ? 'is-invalid' : ''}`}>
          {form.links.length === 0 && <p className="acct-empty"><LinkSimple size={16} /> No links yet.</p>}
          {form.links.map((link, index) => (
            <div className="acct-link-row" key={index}>
              <input aria-label={`Link ${index + 1} label`} maxLength={40} value={link.label} onChange={(e) => setLink(index, 'label', e.target.value)} placeholder="Label" />
              <input aria-label={`Link ${index + 1} address`} type="url" inputMode="url" maxLength={500} value={link.url} onChange={(e) => setLink(index, 'url', e.target.value)} placeholder="https://" />
              <button type="button" className="acct-icon-btn" onClick={() => set('links', form.links.filter((_, i) => i !== index))} aria-label={`Remove link ${index + 1}`} title="Remove"><Trash size={16} /></button>
            </div>
          ))}
          <button type="button" className="acct-add" onClick={() => set('links', [...form.links, { label: '', url: '' }])} disabled={form.links.length >= MAX_LINKS}>
            <Plus size={14} weight="bold" /> Add link <span>{form.links.length}/{MAX_LINKS}</span>
          </button>
        </div>
      </section>

      <div className={`acct-savebar ${dirty || state.saving || state.error ? 'is-visible' : ''}`} role="region" aria-label="Save changes" aria-hidden={!(dirty || state.saving || state.error)}>
        <span className={`acct-savebar-text ${state.error ? 'is-error' : ''}`} role={state.error ? 'alert' : undefined}>
          {state.error ? <><WarningCircle size={16} weight="fill" /> {state.error}</> : 'You have unsaved changes'}
        </span>
        <div>
          <button type="button" className="btn btn-ghost" onClick={discard} disabled={state.saving || !dirty} tabIndex={dirty ? 0 : -1}>Discard</button>
          <button type="submit" className="btn btn-primary" disabled={state.saving || !dirty} tabIndex={dirty ? 0 : -1}>{state.saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
      <div className={`acct-toast ${state.saved ? 'is-visible' : ''}`} role="status" aria-live="polite">
        {state.saved && <><CheckCircle size={17} weight="fill" /> Profile saved</>}
      </div>
    </form>
  )
}
