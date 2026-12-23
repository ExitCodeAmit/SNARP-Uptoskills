import { useEffect, useRef, useState } from 'react'
import { Buildings, Check, CheckCircle, EnvelopeSimple, GraduationCap, Lightbulb, LinkSimple, LockSimple, PencilSimple, Plus, Quotes, Trash, UserCircle, WarningCircle, Wrench } from '@phosphor-icons/react'
import { api } from '../api'
import TagInput from './TagInput'
import { MoreList, ReadMore } from './ReadMore'

const FIELDS = [
  { key: 'name', icon: UserCircle, label: 'Full name', hint: 'Shown on your posts, papers and messages.', type: 'text', max: 100, required: true, autoComplete: 'name' },
  { key: 'institution', icon: Buildings, label: 'Affiliation', hint: 'University, lab or organisation.', type: 'text', max: 200, placeholder: 'University or organisation', autoComplete: 'organization' },
  { key: 'department', icon: GraduationCap, label: 'Department', hint: 'Faculty, school or programme.', type: 'text', max: 160, placeholder: 'Department or faculty' },
  { key: 'bio', icon: Quotes, label: 'Bio', hint: 'A short introduction for other researchers.', type: 'textarea', max: 2000, placeholder: 'What you research, study or build' },
  { key: 'research_interests', icon: Lightbulb, label: 'Research interests', hint: 'Press Enter or comma to add. Up to 20.', type: 'tags', max: 20, itemMax: 80, placeholder: 'AI, education, biology' },
  { key: 'skills', icon: Wrench, label: 'Skills', hint: 'Press Enter or comma to add. Up to 30.', type: 'tags', max: 30, itemMax: 60, placeholder: 'Data analysis, literature review' },
  { key: 'links', icon: LinkSimple, label: 'Links', hint: 'Website, ORCID, GitHub or portfolio. HTTPS only, up to 5.', type: 'links', max: 5 },
]

const snapshot = (user) => ({
  name: user.name ?? '',
  institution: user.institution ?? '',
  department: user.department ?? '',
  bio: user.bio ?? '',
  research_interests: user.research_interests ?? [],
  skills: user.skills ?? [],
  links: (user.links ?? []).map((link) => ({ label: link.label ?? '', url: link.url ?? '' })),
})

function Display({ field, value }) {
  if (field.type === 'tags') return value.length ? <div className="pv-row-more"><MoreList items={value} limit={8} className="pv-row-tags" render={(item) => <li key={item}>{item}</li>} /></div> : null
  if (field.type === 'links') return value.length ? <div className="pv-row-more"><MoreList items={value} limit={3} moreLabel="links" className="pv-row-links" render={(link) => <li key={link.url}><strong>{link.label}</strong><span>{link.url.replace(/^https:\/\//, '').replace(/\/$/, '')}</span></li>} /></div> : null
  if (field.type === 'textarea') return value ? <ReadMore text={value} lines={3} className="pv-row-long" /> : null
  return value ? <p>{value}</p> : null
}

export default function PersonalDetails({ user, email, focus, onFocusHandled, onSaved }) {
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(null)
  const [state, setState] = useState({ saving: false, error: '' })
  const [flash, setFlash] = useState(null)
  const rowRefs = useRef({})
  const values = snapshot(user)

  const start = (key) => {
    setEditing(key)
    setDraft(values[key])
    setState({ saving: false, error: '' })
  }

  useEffect(() => {
    if (!focus) return
    const row = rowRefs.current[focus]
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = setTimeout(() => {
      setEditing(focus)
      setDraft(snapshot(user)[focus])
      setState({ saving: false, error: '' })
      onFocusHandled?.()
    }, 250)
    return () => clearTimeout(timer)
  }, [focus, user, onFocusHandled])

  useEffect(() => {
    if (!editing) return
    const row = rowRefs.current[editing]
    const target = row?.querySelector('input:not([type=hidden]), textarea')
    target?.focus()
  }, [editing])

  useEffect(() => {
    if (!flash) return undefined
    const timer = setTimeout(() => setFlash(null), 1800)
    return () => clearTimeout(timer)
  }, [flash])

  const cancel = () => {
    setEditing(null)
    setDraft(null)
    setState({ saving: false, error: '' })
  }

  const save = async (event) => {
    event?.preventDefault()
    const field = FIELDS.find((item) => item.key === editing)
    let value = draft
    if (field.type === 'text' || field.type === 'textarea') value = draft.trim()
    if (field.type === 'links') value = draft.filter((link) => link.label.trim() || link.url.trim())
    if (field.required && !value) return setState({ saving: false, error: `${field.label} cannot be empty.` })
    if (JSON.stringify(value) === JSON.stringify(values[editing])) return cancel()
    setState({ saving: true, error: '' })
    try {
      const updated = await api('/auth/me', { method: 'PUT', body: { ...values, [editing]: value } })
      onSaved(updated)
      setFlash(editing)
      cancel()
    } catch (err) {
      setState({ saving: false, error: err.message })
    }
  }

  const keyDown = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); cancel() }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) save(event)
  }

  const editor = (field) => {
    if (field.type === 'text') {
      return <input id={`pv-edit-${field.key}`} value={draft} maxLength={field.max} placeholder={field.placeholder} autoComplete={field.autoComplete} onChange={(e) => setDraft(e.target.value)} />
    }
    if (field.type === 'textarea') {
      return <>
        <textarea id={`pv-edit-${field.key}`} rows={5} value={draft} maxLength={field.max} placeholder={field.placeholder} onChange={(e) => setDraft(e.target.value)} />
        <small className="pv-row-count">{draft.length}/{field.max}</small>
      </>
    }
    if (field.type === 'tags') {
      return <TagInput id={`pv-edit-${field.key}`} value={draft} onChange={setDraft} max={field.max} maxLength={field.itemMax} placeholder={field.placeholder} />
    }
    return <div className="pv-link-editor">
      {draft.map((link, index) => (
        <div className="pv-link-edit" key={index}>
          <input aria-label={`Link ${index + 1} label`} maxLength={40} value={link.label} placeholder="Label" onChange={(e) => setDraft(draft.map((item, i) => (i === index ? { ...item, label: e.target.value } : item)))} />
          <input aria-label={`Link ${index + 1} address`} type="url" inputMode="url" maxLength={500} value={link.url} placeholder="https://" onChange={(e) => setDraft(draft.map((item, i) => (i === index ? { ...item, url: e.target.value } : item)))} />
          <button type="button" className="pv-icon-btn" onClick={() => setDraft(draft.filter((_, i) => i !== index))} aria-label={`Remove link ${index + 1}`}><Trash size={15} /></button>
        </div>
      ))}
      <button type="button" className="pv-add" onClick={() => setDraft([...draft, { label: '', url: '' }])} disabled={draft.length >= field.max}><Plus size={13} weight="bold" /> Add link</button>
    </div>
  }

  return (
    <div className="pv-rows">
      <div className="pv-row is-locked">
        <div className="pv-row-label"><span className="pv-row-icon"><EnvelopeSimple size={16} weight="fill" /></span><span>Email</span></div>
        <div className="pv-row-value"><p>{email}</p></div>
        <span className="pv-row-lock" title="Used to sign in. Only you can see it."><LockSimple size={15} /> Private</span>
      </div>
      {FIELDS.map((field) => {
        const open = editing === field.key
        return (
          <form key={field.key} ref={(node) => { rowRefs.current[field.key] = node }} className={`pv-row ${open ? 'is-editing' : ''} ${flash === field.key ? 'is-saved' : ''}`} onSubmit={save} onKeyDown={open ? keyDown : undefined} noValidate>
            <div className="pv-row-label">
              <span className="pv-row-icon"><field.icon size={16} weight="fill" /></span>
              <label htmlFor={open ? `pv-edit-${field.key}` : undefined}>{field.label}</label>
            </div>
            <div className="pv-row-value">
              {open ? <>
                <small className="pv-row-hint">{field.hint}</small>
                {editor(field)}
                {state.error && <p className="pv-row-error" role="alert"><WarningCircle size={14} weight="fill" /> {state.error}</p>}
                <div className="pv-row-actions">
                  <button type="button" className="pv-btn pv-btn-ghost" onClick={cancel} disabled={state.saving}>Cancel</button>
                  <button type="submit" className="pv-btn pv-btn-solid" disabled={state.saving}>{state.saving ? 'Saving…' : <><Check size={14} weight="bold" /> Save</>}</button>
                </div>
              </> : <Display field={field} value={values[field.key]} />}
              {!open && !(Array.isArray(values[field.key]) ? values[field.key].length : values[field.key]) && <p className="pv-row-empty">Not added</p>}
            </div>
            {!open && (
              <button type="button" className="pv-row-edit" onClick={() => start(field.key)} disabled={Boolean(editing)} aria-label={`Edit ${field.label}`}>
                {flash === field.key ? <><CheckCircle size={15} weight="fill" /> Saved</> : <><PencilSimple size={14} /> Edit</>}
              </button>
            )}
          </form>
        )
      })}
    </div>
  )
}
