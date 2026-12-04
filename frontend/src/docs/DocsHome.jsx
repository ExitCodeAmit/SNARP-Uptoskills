import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowSquareOut, Check, Crown, Eye, FileText, LinkSimple, MagnifyingGlass, NotePencil, PencilSimple, Plus, SignOut, Star, Trash, X,
} from '@phosphor-icons/react'
import { api } from '../api'
import { Avatar } from '../components/ui'
import { Overlay } from '../components/Overlay'
import CardMenu from '../components/CardMenu'
import ConfirmDialog from '../components/ConfirmDialog'
import { timeAgo } from '../format'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'starred', label: 'Starred' },
  { key: 'owned', label: 'Owned by me' },
  { key: 'shared', label: 'Shared with me' },
]
const SORTS = {
  edited: { label: 'Last edited', compare: (a, b) => new Date(b.updated_at) - new Date(a.updated_at) },
  name: { label: 'Name', compare: (a, b) => a.title.localeCompare(b.title) },
  words: { label: 'Longest', compare: (a, b) => (b.word_count ?? 0) - (a.word_count ?? 0) },
}
const ACCESS = { owner: 'Owner', editor: 'Can edit', viewer: 'Can view' }
const HUES = [212, 168, 262, 24, 330, 140]

const hueFor = (id) => HUES[[...String(id)].reduce((sum, char) => sum + char.charCodeAt(0), 0) % HUES.length]
const readMinutes = (words) => Math.max(1, Math.round(words / 220))
const editedToday = (date) => Date.now() - new Date(date) < 86400000

function DocCard({ doc, onStar, onEdit, onRemove, onCopy }) {
  const lines = (doc.preview_text ?? '').split('\n').filter(Boolean).slice(0, 7)
  const people = [{ id: doc.owner_id, name: doc.owner_name, avatar_url: doc.owner_avatar_url }, ...(doc.members ?? [])]
  const extra = Math.max(0, (doc.member_count ?? 0) + 1 - people.length)
  const words = doc.word_count ?? 0
  const fresh = editedToday(doc.updated_at)
  const AccessIcon = doc.permission === 'owner' ? Crown : doc.permission === 'editor' ? PencilSimple : Eye
  return (
    <article className={`docs-card ${doc.starred ? 'is-starred' : ''}`} style={{ '--doc-hue': hueFor(doc.id) }}>
      <div className="docs-card-media">
        <Link to={`/docs/${doc.id}`} className="docs-card-stage" tabIndex={-1} aria-hidden="true">
          <span className="docs-sheet">
            <strong className="docs-sheet-title">{doc.title}</strong>
            {lines.length
              ? lines.map((line, index) => <span key={index} className={index === 0 && line.length < 70 ? 'docs-sheet-lead' : ''}>{line}</span>)
              : <span className="docs-sheet-blank"><i /><i /><i /><i /></span>}
          </span>
        </Link>
        <div className="docs-card-overlay">
          <span className="docs-card-pill"><AccessIcon size={15} weight="bold" /> {ACCESS[doc.permission]}</span>
          <span className="docs-card-tools">
            <button type="button" className="docs-glass" onClick={() => onCopy(doc)} aria-label={`Copy link to ${doc.title}`} title="Copy link">
              <LinkSimple size={18} weight="bold" />
            </button>
            <button type="button" className={`docs-glass docs-star ${doc.starred ? 'active' : ''}`} onClick={() => onStar(doc)} aria-pressed={!!doc.starred}
              aria-label={doc.starred ? `Unstar ${doc.title}` : `Star ${doc.title}`} title={doc.starred ? 'Unstar' : 'Star'}>
              <Star size={18} weight={doc.starred ? 'fill' : 'bold'} />
            </button>
            <CardMenu label={`Options for ${doc.title}`} items={[
              ...(doc.permission === 'owner' ? [
                { label: 'Rename / describe', icon: NotePencil, onClick: () => onEdit(doc) },
                { label: 'Delete', icon: Trash, danger: true, onClick: () => onRemove(doc) },
              ] : [{ label: 'Leave document', icon: SignOut, danger: true, onClick: () => onRemove(doc) }]),
            ]} />
          </span>
        </div>
      </div>

      <div className="docs-card-body">
        <div className="docs-card-head">
          <div className="docs-card-heading">
            <h2><Link to={`/docs/${doc.id}`} className="docs-card-link">{doc.title}</Link></h2>
            <p className="docs-card-sub">
              <span>{words ? `${readMinutes(words)} min read` : 'Not started'}</span>
              <time className={`docs-card-status ${fresh ? 'fresh' : ''}`} dateTime={doc.updated_at} title={new Date(doc.updated_at).toLocaleString()}>
                Edited {timeAgo(doc.updated_at)}
              </time>
            </p>
          </div>
          <p className="docs-card-count"><strong>{words.toLocaleString('en')}</strong> words</p>
        </div>
        {doc.description && <p className="docs-card-desc">{doc.description}</p>}
        <div className="docs-card-foot">
          <span className="docs-avatars">
            {people.map((person) => <Avatar key={person.id} name={person.name} src={person.avatar_url} size="sm" />)}
            {extra > 0 && <span className="docs-avatars-more">+{extra}</span>}
          </span>
          <span className="docs-people-label" title={people.map((person) => person.name).join(', ')}>
            {doc.permission === 'owner' ? (doc.member_count ? `You + ${doc.member_count}` : 'Only you') : `By ${doc.owner_name}`}
          </span>
          <Link to={`/docs/${doc.id}`} className="btn btn-primary docs-card-open" tabIndex={-1}>
            <ArrowSquareOut size={16} weight="bold" /> Open
          </Link>
        </div>
      </div>
    </article>
  )
}

export function DocDetailsDialog({ doc, onClose, onSaved }) {
  const [title, setTitle] = useState(doc?.title ?? '')
  const [description, setDescription] = useState(doc?.description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const creating = !doc
  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = { title: title.trim(), description: description.trim() }
      onSaved(await api(creating ? '/docs' : `/docs/${doc.id}`, { method: creating ? 'POST' : 'PATCH', body }))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Overlay className="docs-dialog" labelledBy="docs-details-title" onClose={() => { if (!busy) onClose() }}>
      <form onSubmit={submit}>
        <header className="docs-dialog-head">
          <h2 id="docs-details-title">{creating ? 'New document' : 'Document details'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="docs-dialog-body">
          <label className="docs-field">
            <span>Title</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} placeholder="e.g. Literature review on low-resource NLP" required autoFocus />
          </label>
          <label className="docs-field">
            <span>Description <small>(optional)</small></span>
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} rows={3} placeholder="What is this document for? Collaborators see this." />
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
        </div>
        <footer className="docs-dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !title.trim()}>{busy ? 'Saving…' : creating ? 'Create document' : 'Save'}</button>
        </footer>
      </form>
    </Overlay>
  )
}

function Invitations({ invitations, onAnswered }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const answer = async (invitation, action) => {
    setBusy(invitation.id + action)
    setError('')
    try {
      await api(`/docs/invitations/${invitation.id}/respond`, { method: 'POST', body: { action } })
      onAnswered(invitation, action)
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }
  return (
    <section className="docs-invites" aria-labelledby="docs-invites-title">
      <h2 id="docs-invites-title">Invitations <span>{invitations.length}</span></h2>
      {error && <p className="field-error" role="alert">{error}</p>}
      <ul>
        {invitations.map((invitation) => (
          <li key={invitation.id}>
            <Avatar name={invitation.inviter_name} src={invitation.inviter_avatar_url} size="sm" />
            <span className="docs-invite-copy">
              <strong>{invitation.document_title}</strong>
              <small>{invitation.inviter_name} invited you to {invitation.permission === 'editor' ? 'edit' : 'view'} · {timeAgo(invitation.created_at)}</small>
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => answer(invitation, 'reject')} disabled={!!busy}>{busy === `${invitation.id}reject` ? 'Declining…' : 'Decline'}</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => answer(invitation, 'accept')} disabled={!!busy}><Check size={15} weight="bold" /> {busy === `${invitation.id}accept` ? 'Joining…' : 'Accept'}</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function DocsHome({ user }) {
  const navigate = useNavigate()
  const [docs, setDocs] = useState(null)
  const [invitations, setInvitations] = useState([])
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('edited')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      api(`/docs${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`)
        .then((list) => { if (active) { setDocs(list); setError('') } })
        .catch((err) => { if (active) { setDocs([]); setError(err.message) } })
    }, query ? 250 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [query, reload])

  useEffect(() => {
    let active = true
    const load = () => api('/docs/invitations').then((list) => { if (active) setInvitations(list) }).catch(() => {})
    load()
    const timer = setInterval(load, 30000)
    return () => { active = false; clearInterval(timer) }
  }, [])

  const answered = (invitation, action) => {
    setInvitations((list) => list.filter((item) => item.id !== invitation.id))
    if (action === 'accept') navigate(`/docs/${invitation.document_id}`)
  }

  const remove = async () => {
    const doc = removing
    if (doc.permission === 'owner') await api(`/docs/${doc.id}`, { method: 'DELETE' })
    else await api(`/docs/${doc.id}/members/${user.id}`, { method: 'DELETE' })
    setDocs((list) => list.filter((item) => item.id !== doc.id))
    setRemoving(null)
  }

  const star = async (doc) => {
    const starred = !doc.starred
    setDocs((list) => list.map((item) => (item.id === doc.id ? { ...item, starred } : item)))
    try { await api(`/docs/${doc.id}/star`, { method: 'PUT', body: { starred } }) } catch (err) {
      setDocs((list) => list.map((item) => (item.id === doc.id ? { ...item, starred: !starred } : item)))
      setError(err.message)
    }
  }

  const copyLink = async (doc) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/docs/${doc.id}`)
      setNotice('Link copied. Only people you invite can open it.')
    } catch { setNotice('Could not copy the link') }
    setTimeout(() => setNotice(''), 2600)
  }

  const matches = (doc, key) => key === 'all' || (key === 'starred' ? doc.starred : key === 'owned' ? doc.permission === 'owner' : doc.permission !== 'owner')
  const counts = Object.fromEntries(FILTERS.map(({ key }) => [key, (docs ?? []).filter((doc) => matches(doc, key)).length]))
  const shown = (docs ?? []).filter((doc) => matches(doc, filter))
    .sort((a, b) => (filter === 'all' && a.starred !== b.starred ? (a.starred ? -1 : 1) : SORTS[sort].compare(a, b)))
  return (
    <div className="page docs-home">
      <header className="docs-home-head">
        <div>
          <h1>Docs</h1>
          <p>Write research documents together, in real time. Everyone sees each other's cursors and changes save automatically.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={18} weight="bold" /> New document</button>
      </header>

      {invitations.length > 0 && <Invitations invitations={invitations} onAnswered={answered} />}

      <div className="docs-toolbar-line">
        <div className="docs-filter" role="tablist" aria-label="Show documents">
          {FILTERS.map((item) => (
            <button key={item.key} type="button" role="tab" aria-selected={filter === item.key} className={filter === item.key ? 'active' : ''} onClick={() => setFilter(item.key)}>
              {item.key === 'starred' && <Star size={13} weight="fill" />}{item.label}{docs && <b>{counts[item.key]}</b>}
            </button>
          ))}
        </div>
        <label className="docs-search">
          <MagnifyingGlass size={17} />
          <span className="sr-only">Search documents</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles and descriptions" maxLength={120} />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}
        </label>
        <select className="docs-sort" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort documents">
          {Object.entries(SORTS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </div>
      {notice && <p className="docs-notice" role="status"><Check size={15} weight="bold" /> {notice}</p>}

      {error && <p className="alert" role="alert">{error}</p>}

      {docs === null ? (
        <div className="docs-grid" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="docs-card docs-card-skeleton skeleton" />)}</div>
      ) : shown.length === 0 ? (
        <div className="panel empty docs-empty">
          <span className="docs-empty-icon"><FileText size={30} weight="duotone" /></span>
          <h3>{query ? 'No documents match your search' : filter === 'shared' ? 'Nothing shared with you yet' : filter === 'starred' ? 'No starred documents' : 'Start your first research document'}</h3>
          <p>{query ? 'Try other words or clear the search.' : filter === 'shared' ? 'When someone invites you and you accept, the document appears here.' : filter === 'starred' ? 'Press the star on a document to keep it at the top of your list.' : 'Draft a paper, a literature review or lab notes, then invite collaborators to write with you.'}</p>
          {!query && (filter === 'all' || filter === 'owned') && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={18} weight="bold" /> New document</button>}
        </div>
      ) : (
        <div className="docs-grid">
          {shown.map((doc) => <DocCard key={doc.id} doc={doc} onStar={star} onEdit={setEditing} onRemove={setRemoving} onCopy={copyLink} />)}
        </div>
      )}

      {creating && <DocDetailsDialog onClose={() => setCreating(false)} onSaved={(doc) => navigate(`/docs/${doc.id}`)} />}
      {editing && <DocDetailsDialog doc={editing} onClose={() => setEditing(null)} onSaved={(doc) => { setEditing(null); setDocs((list) => list.map((item) => (item.id === doc.id ? { ...item, ...doc } : item))); setReload((n) => n + 1) }} />}
      {removing && (
        <ConfirmDialog
          title={removing.permission === 'owner' ? 'Delete this document?' : 'Leave this document?'}
          message={removing.permission === 'owner'
            ? `"${removing.title}" and everything written in it will be permanently deleted for everyone.`
            : `You will lose access to "${removing.title}". The owner can invite you again.`}
          confirmText={removing.permission === 'owner' ? 'Delete document' : 'Leave'}
          onCancel={() => setRemoving(null)}
          onConfirm={remove}
        />
      )}
    </div>
  )
}
