import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowSquareOut, ArrowUUpLeft, ArrowsClockwise, Article, Buildings, CalendarBlank, CaretDown, Check, UserCircle, EnvelopeSimple, SignIn, CheckCircle, ClipboardText, ClockCounterClockwise, Eye, EyeSlash, Flag, Key, Lock, LockOpen,
  FilePdf, ImageSquare, LinkSimple, MagnifyingGlass, NotePencil, Play, Prohibit, SealCheck, ShieldCheck, ShieldWarning, SquaresFour, Trash, UserMinus, UserPlus, Users, Warning, XCircle,
} from '@phosphor-icons/react'
import { api, apiBlob, isAdminArea } from '../api'
import { REPORT_REASON_LABEL, REPORT_STATUS_LABEL } from '../reportReasons'
import { Avatar, PageHeader } from '../components/ui'
import PdfAttachment from '../components/PdfAttachment'
import ModerationFlags from '../components/ModerationFlags'
import { ExpandableText } from '../components/RichText'
import { ROLE_LABEL as SITE_ROLE_LABEL, timeAgo } from '../format'
import PasswordMeter from '../components/PasswordMeter'
import ConsoleDock from '../components/ConsoleDock'
import { passwordProblem } from '../password'
import { StatusTag } from './review'

const PAGE_SIZE = 20
const ROLE_LABEL = { ...SITE_ROLE_LABEL, admin: isAdminArea() ? 'Super Admin' : SITE_ROLE_LABEL.admin, system: 'System' }

function SiteLink({ to, children, ...props }) {
  if (isAdminArea()) return <a href={to} target="_blank" rel="noreferrer" {...props}>{children}</a>
  return <Link to={to} {...props}>{children}</Link>
}
const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '-')
const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-')
const query = (params) => {
  const search = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null))
  return search.toString() ? `?${search}` : ''
}
const STATUS_FILTERS = [
  ['all', 'All'], ['pending', 'Pending'], ['under_review', 'Under review'], ['approved', 'Approved'],
  ['published', 'Published'], ['rejected', 'Rejected'], ['revision_requested', 'Changes requested'], ['coauthor_check', 'Co-author check'],
]
const DECISION_LABEL = {
  approved: 'Approved', rejected: 'Rejected', revision_requested: 'Changes requested', resubmitted: 'Revised and resubmitted',
  coauthor_update: 'Corrected PDF sent to co-authors', coauthors_approved: 'All co-authors approved', under_review: 'Verification started',
  released: 'Returned to the queue', published: 'Published', status_changed: 'Status changed by an administrator',
}
const ACTION_LABEL = {
  'paper.approved': 'Approved paper', 'paper.rejected': 'Rejected paper', 'paper.published': 'Published paper',
  'paper.published_by_author': 'Published paper', 'paper.revision_requested': 'Requested changes', 'paper.review_started': 'Started paper review',
  'paper.review_released': 'Returned paper to queue', 'paper.status_changed': 'Changed paper status', 'paper.note_added': 'Added review note',
  'paper.withdrawn': 'Withdrew paper', 'paper.resubmitted': 'Resubmitted paper', 'user.blocked': 'Blocked user', 'user.password_set': 'Set user password', 'user.unblocked': 'Unblocked user',
  'user.role_changed': 'Changed role', 'moderator.added': 'Added moderator', 'moderator.removed': 'Removed moderator',
  'moderator.suspended': 'Suspended moderator', 'moderator.reactivated': 'Reactivated moderator', 'account.role_change': 'Switched account type',
  'account.delete': 'Deleted account', 'account.password_reset': 'Reset password', 'report.review_started': 'Started report review', 'report.verified': 'Verified report', 'report.rejected': 'Rejected report', 'report.content_removed': 'Removed reported content', 'report.warning_issued': 'Issued warning', 'user.auto_suspended': 'Suspended automatically', 'reel.remove': 'Removed reel', 'report.reviewed': 'Resolved report', 'report.dismissed': 'Dismissed report', 'paper_report.reviewed': 'Resolved paper report', 'paper_report.dismissed': 'Dismissed paper report',
  'post.remove': 'Removed post', 'comment.remove': 'Removed comment', 'admin.login': 'Signed in to the desk',
  'moderation_flag.approved': 'Approved flagged item', 'moderation_flag.rejected': 'Rejected flagged content',
  'moderation_flag.escalated': 'Escalated flag to Super Admin', 'moderation_flag.dismissed': 'Dismissed flag',
  'moderation_flag.warned': 'Warned flagged author', 'moderation_flag.removed': 'Removed flagged content',
  'moderation_flag.scan': 'Ran automated content scan',
  'admin.2fa_enabled': 'Turned on two-step sign-in', 'admin.2fa_disabled': 'Turned off two-step sign-in', 'admin.2fa_backup_codes': 'Made new backup codes', 'admin.2fa_reset': 'Reset two-step sign-in',
}
const AUDIT_FILTERS = [['', 'All actions'], ['paper.', 'Papers'], ['user.', 'Users'], ['moderator.', 'Moderators'], ['account.', 'Accounts'], ['report.', 'Reports'], ['moderation_flag.', 'Flagged content'], ['post.', 'Posts']]

function useApi(path) {
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState({ path: null, nonce: -1, data: null, error: '' })
  useEffect(() => {
    if (!path) return undefined
    let active = true
    api(path)
      .then((data) => { if (active) setState({ path, nonce, data, error: '' }) })
      .catch((err) => { if (active) setState({ path, nonce, data: null, error: err.message }) })
    return () => { active = false }
  }, [path, nonce])
  const same = state.path === path
  return {
    data: same ? state.data : null,
    error: same ? state.error : '',
    loading: !same || state.nonce !== nonce,
    reload: useCallback(() => setNonce((n) => n + 1), []),
  }
}

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function useToasts() {
  const [toasts, setToasts] = useState([])
  const push = useCallback((text, tone = 'success') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts((list) => [...list, { id, text, tone }])
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4500)
  }, [])
  const view = (
    <div className="console-toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <p key={t.id} className={`console-toast ${t.tone}`}>
          {t.tone === 'success' ? <CheckCircle size={16} weight="fill" /> : <XCircle size={16} weight="fill" />} {t.text}
        </p>
      ))}
    </div>
  )
  return [push, view]
}

function ConfirmDialog({ title, body, confirmLabel, tone = 'primary', reason, run, onClose }) {
  const ref = useRef(null)
  const fieldId = useId()
  const [text, setText] = useState('')
  const [state, setState] = useState({ busy: false, error: '' })
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  const submit = async (e) => {
    e.preventDefault()
    const value = text.trim()
    if (reason && value.length < (reason.min ?? 0)) {
      setState({ busy: false, error: `${reason.label} must be at least ${reason.min} characters.` })
      return
    }
    setState({ busy: true, error: '' })
    try {
      await run(value)
      onClose()
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  return (
    <dialog ref={ref} className="console-dialog" aria-labelledby={`${fieldId}-title`} onCancel={(e) => { e.preventDefault(); if (!state.busy) onClose() }}>
      <form onSubmit={submit}>
        <h2 id={`${fieldId}-title`}>{title}</h2>
        {body && <p className="muted-sm">{body}</p>}
        {reason && (
          <div className="field">
            <label htmlFor={fieldId}>{reason.label}{reason.min ? '' : ' (optional)'}</label>
            <textarea id={fieldId} rows={4} value={text} maxLength={reason.max ?? 2000} onChange={(e) => setText(e.target.value)}
              placeholder={reason.placeholder} aria-invalid={!!state.error} autoFocus />
          </div>
        )}
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <div className="console-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={state.busy}>Cancel</button>
          <button type="submit" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} disabled={state.busy}>{state.busy ? 'Working…' : confirmLabel}</button>
        </div>
      </form>
    </dialog>
  )
}

function SetPasswordDialog({ user, onDone, onClose }) {
  const ref = useRef(null)
  const id = useId()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState({ busy: false, error: '' })
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  const edit = (setter) => (e) => { setter(e.target.value); setState((c) => ({ ...c, error: '' })) }
  const submit = async (e) => {
    e.preventDefault()
    const problem = passwordProblem(password, user)
    if (problem) return setState({ busy: false, error: problem })
    if (password !== confirm) return setState({ busy: false, error: 'Passwords do not match' })
    setState({ busy: true, error: '' })
    try {
      await api(`/admin/users/${user.id}/password`, { method: 'PUT', body: { password } })
      onDone()
      onClose()
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  return (
    <dialog ref={ref} className="console-dialog" aria-labelledby={`${id}-title`} onCancel={(e) => { e.preventDefault(); if (!state.busy) onClose() }}>
      <form onSubmit={submit} noValidate>
        <h2 id={`${id}-title`}>Set new password</h2>
        <p className="muted-sm">{user.name} · {user.email}</p>
        <div className="field">
          <label htmlFor={`${id}-pw`}>New password</label>
          <div className="password">
            <input id={`${id}-pw`} type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={edit(setPassword)} autoFocus />
            <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeSlash size={18} /> : <Eye size={18} />}</button>
          </div>
          <PasswordMeter password={password} context={user} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-confirm`}>Confirm password</label>
          <input id={`${id}-confirm`} type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={edit(setConfirm)} />
        </div>
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <div className="console-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={state.busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={state.busy}>{state.busy ? 'Saving…' : 'Set password'}</button>
        </div>
      </form>
    </dialog>
  )
}

function useConfirm() {
  const [dialog, setDialog] = useState(null)
  const ask = useCallback((options) => setDialog({ ...options, key: Date.now() }), [])
  const view = dialog && <ConfirmDialog key={dialog.key} {...dialog} onClose={() => setDialog(null)} />
  return [ask, view]
}


function ConsoleNav({ label, items, active, onSelect }) {
  return (
    <>
    <ConsoleDock label={label} items={items} active={active} onSelect={onSelect} />
    <nav className="console-nav" aria-label={label}>
      {items.map(({ id, label: text, icon: Icon, badge }) => (
        <button key={id} type="button" className={active === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined} onClick={() => onSelect(id)}>
          <Icon size={17} aria-hidden="true" />
          <span className="desk-label">{text}</span>
          {badge > 0 && <span className="desk-count" aria-label={`${badge} waiting`}>{badge}</span>}
        </button>
      ))}
    </nav>
    </>
  )
}

function StatCard({ label, value, tone = '', hint }) {
  return (
    <div className={`panel console-stat ${Number(value) > 0 ? tone : ""}`}>
      <span>{label}</span>
      <strong>{value ?? '-'}</strong>
      {hint && <small>{hint}</small>}
    </div>
  )
}

function Pager({ page, total, limit = PAGE_SIZE, onPage }) {
  const pages = Math.max(1, Math.ceil((total ?? 0) / limit))
  if (pages <= 1) return null
  return (
    <div className="console-pager">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPage(page - 1)} disabled={page <= 1}>Previous</button>
      <span className="muted-sm">Page {page} of {pages} · {total} total</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPage(page + 1)} disabled={page >= pages}>Next</button>
    </div>
  )
}

function SearchBox({ value, onChange, placeholder, label }) {
  return (
    <label className="console-search">
      <MagnifyingGlass size={16} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  )
}

function Loading({ text = 'Loading…' }) {
  return <div className="panel console-empty" aria-busy="true"><p className="muted-sm">{text}</p></div>
}

function Empty({ title, text }) {
  return <div className="panel console-empty"><h3>{title}</h3>{text && <p>{text}</p>}</div>
}

function AccountStatus({ user }) {
  if (user.blocked_at) return <span className="tag tag-danger">{user.role === 'moderator' ? 'Suspended' : 'Blocked'}</span>
  if (user.email_verified === false || user.email_verified_at === null) return <span className="tag tag-pending">Unverified</span>
  return <span className="tag tag-success">Active</span>
}

function UserCard({ user, onOpen }) {
  const state = user.blocked_at ? 'blocked' : user.email_verified === false || user.email_verified_at === null ? 'unverified' : 'active'
  const stateLabel = state === 'blocked' ? (user.role === 'moderator' ? 'Suspended' : 'Blocked') : state === 'unverified' ? 'Unverified' : 'Active'
  const since = new Date(user.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
  return (
    <li>
      <button type="button" className={`console-ucard is-${state}`} onClick={() => onOpen(user.id)}>
        <span className="console-ucard-ring"><Avatar name={user.name} src={user.avatar_url} size="sm" /></span>
        <span className="console-ucard-main">
          <span className="console-ucard-top"><strong>{user.name}</strong><RoleTag role={user.role} /></span>
          <small className="console-ucard-mail">{user.email}</small>
          <span className="console-ucard-meta"><b>{stateLabel}</b><span>{user.last_login_at ? `Seen ${timeAgo(user.last_login_at)}` : 'Never signed in'}</span><span>Since {since}</span></span>
        </span>
        <span className="console-ucard-count"><strong>{user.paper_count}</strong><small>{user.paper_count === 1 ? 'paper' : 'papers'}</small></span>
      </button>
    </li>
  )
}

function RoleTag({ role }) {
  return <span className={`tag console-role ${role}`}>{ROLE_LABEL[role] ?? role}</span>
}

function PaperList({ admin, view, onView, filters, onOpen }) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const search = useDebounced(q.trim())
  const path = `${admin ? '/admin/papers' : '/moderation/papers'}${query({ status: view, q: search, page, limit: PAGE_SIZE })}`
  const { data, error, loading } = useApi(path)
  const counts = useApi(admin && filters ? '/admin/overview' : null).data
  const select = (next) => { setPage(1); onView(next) }
  const countOf = (id) => counts?.[id === 'all' ? 'papers_total' : `papers_${id}`]
  return (
    <section aria-label="Papers" className="console-papers">
      <div className="console-toolbar console-paper-tools">
        <SearchBox value={q} onChange={(value) => { setQ(value); setPage(1) }} placeholder="Search papers" label="Search papers" />
        {filters && <StatusPicker options={filters} value={view} countOf={countOf} onChange={select} />}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading text="Loading papers…" /> : data?.papers.length ? (
        <>
          <ul className="console-pcards">
            {data.papers.map((paper) => (
              <li key={paper.id}>
                <button type="button" className={`console-pcard ps-${paper.status}`} onClick={() => onOpen(paper.id)}>
                  <span className="console-pcard-mark"><Article size={18} weight="duotone" /></span>
                  <span className="console-pcard-main">
                    <strong className="console-pcard-title">{paper.title}</strong>
                    <small className="console-pcard-by">{paper.submitter_name}{paper.domain ? ` · ${paper.domain}` : ''}</small>
                    <span className="console-pcard-meta">
                      <b>{STATUS_LABEL[paper.status] ?? paper.status}{paper.round > 1 ? ` · R${paper.round}` : ''}</b>
                      <span>{formatDate(paper.resubmitted_at ?? paper.created_at)}</span>
                      {paper.similar_score != null && <em><Warning size={11} weight="fill" /> {overlap(paper.similar_score)}</em>}
                    </span>
                  </span>
                  <span className="console-pcard-count"><strong>{paper.review_count ?? 0}</strong><small>{paper.review_count === 1 ? 'review' : 'reviews'}</small></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="console-table-wrap console-paper-table">
            <table className="console-table">
              <thead>
                <tr><th scope="col">Paper</th><th scope="col">Status</th><th scope="col">Submitted by</th><th scope="col">Moderator</th><th scope="col">Submitted</th><th scope="col"><span className="sr-only">Open</span></th></tr>
              </thead>
              <tbody>
                {data.papers.map((paper) => (
                  <tr key={paper.id}>
                    <td data-label="Paper">
                      <button type="button" className="console-link" onClick={() => onOpen(paper.id)}>{paper.title}</button>
                      <small>{paper.domain}{paper.round > 1 ? ` · round ${paper.round}` : ''}{paper.review_count ? ` · ${paper.review_count} peer review${paper.review_count === 1 ? '' : 's'}` : ''}</small>
                      {paper.similar_score != null && <span className="console-overlap">{overlap(paper.similar_score)} text overlap with another paper</span>}
                    </td>
                    <td data-label="Status"><StatusTag status={paper.status} round={paper.round} /></td>
                    <td data-label="Submitted by">{paper.submitter_name}</td>
                    <td data-label="Moderator">{paper.reviewer_name ?? paper.assignee_name ?? <span className="muted-sm">-</span>}</td>
                    <td data-label="Submitted">{formatDate(paper.resubmitted_at ?? paper.created_at)}</td>
                    <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(paper.id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      ) : <Empty title="No papers here" text={search ? 'Try a different search.' : 'Papers that match this view will appear here.'} />}
    </section>
  )
}

const overlap = (score) => `${Math.round(score * 100)}%`
const STATUS_LABEL = Object.fromEntries(STATUS_FILTERS)

function StatusPicker({ options, value, countOf, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const current = options.find(([id]) => id === value) ?? options[0]
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key) }
  }, [open])
  return (
    <div ref={ref} className={`console-picker ${open ? 'is-open' : ''}`}>
      <button type="button" className={`console-picker-btn ps-${current[0]}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`Status: ${current[1]}`} onClick={() => setOpen((v) => !v)}>
        <i aria-hidden="true" /><span>{current[1]}</span>{countOf(current[0]) != null && <b>{countOf(current[0])}</b>}<CaretDown size={13} weight="bold" />
      </button>
      {open && (
        <>
          <button type="button" className="console-picker-scrim" aria-label="Close" onClick={() => setOpen(false)} />
          <ul className="console-picker-menu" role="listbox" aria-label="Status">
            {options.map(([id, label]) => (
              <li key={id}>
                <button type="button" role="option" aria-selected={id === value} className={`ps-${id} ${id === value ? 'active' : ''}`} onClick={() => { setOpen(false); onChange(id) }}>
                  <i aria-hidden="true" /><span>{label}</span>{countOf(id) != null && <b>{countOf(id)}</b>}{id === value && <Check size={14} weight="bold" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function SimilarPapers({ papers, onOpenPaper }) {
  if (!papers?.length) return null
  return (
    <section className="panel review-section console-similar" aria-label="Similar papers">
      <h3>Similar text found</h3>
      <p className="muted-sm">These papers share a large part of their wording with this one. Open them side by side before deciding.</p>
      <ul>
        {papers.map((other) => (
          <li key={other.id}>
            <strong className="console-overlap-score">{overlap(other.score)}</strong>
            <div>
              <button type="button" className="console-link" onClick={() => onOpenPaper(other.id)}>{other.title}</button>
              <small>{other.submitter_name}{other.same_submitter ? ' (same submitter)' : ''} · submitted {formatDate(other.created_at)} · <StatusTag status={other.status} /></small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function PaperReview({ id, admin, onBack, onOpenPaper, notify }) {
  const { data: paper, error, loading, reload } = useApi(`/moderation/papers/${id}`)
  const [ask, dialog] = useConfirm()
  const [note, setNote] = useState('')
  const [noteState, setNoteState] = useState({ saving: false, error: '' })
  const [override, setOverride] = useState('')

  if (error) return <div><button type="button" className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back to papers</button><p className="alert" role="alert">{error}</p></div>
  if (loading && !paper) return <Loading text="Loading paper…" />

  const act = (path, body, message) => async () => {
    await api(`/moderation/papers/${paper.id}/${path}`, { method: 'PATCH', body })
    notify(message)
    reload()
  }
  const decide = (action) => {
    if (action === 'start-review') return act('start-review', {}, 'You are now reviewing this paper.')().catch((err) => notify(err.message, 'error'))
    if (action === 'release') {
      return ask({ title: 'Return to queue?', body: 'Another moderator will be able to pick this paper up.', confirmLabel: 'Return to queue', run: act('release', {}, 'Paper returned to the queue.') })
    }
    if (action === 'approve') {
      return ask({
        title: 'Approve this paper?', body: 'The main author is notified and can publish it. It stays private until it is published.',
        confirmLabel: 'Approve', reason: { label: 'Message to the author', min: 0, max: 2000, placeholder: 'What did you verify?' },
        run: (text) => act('approve', { comment: text }, 'Paper approved. The author has been notified.')(),
      })
    }
    if (action === 'request-revision') {
      return ask({
        title: 'Request changes', body: 'The author can revise and resubmit the paper.', confirmLabel: 'Send request',
        reason: { label: 'Requested changes', min: 10, max: 5000, placeholder: 'List what must change before it can be approved.' },
        run: (text) => act('request-revision', { note: text }, 'Changes requested. The author has been notified.')(),
      })
    }
    return ask({
      title: 'Reject this paper?', body: 'Rejected papers cannot be resubmitted or published. The author sees your reason.', confirmLabel: 'Reject paper', tone: 'danger',
      reason: { label: 'Rejection reason', min: 5, max: 2000, placeholder: 'Explain why the paper is rejected.' },
      run: (text) => act('reject', { reason: text }, 'Paper rejected. The author has been notified.')(),
    })
  }
  const changeStatus = () => ask({
    title: `Change status to ${STATUS_FILTERS.find(([value]) => value === override)?.[1].toLowerCase()}?`,
    body: 'This overrides the normal workflow. The authors are notified and the change is written to the audit log.', confirmLabel: 'Change status', tone: 'danger',
    reason: { label: 'Reason', min: 5, max: 2000, placeholder: 'Why is this change needed?' },
    run: async (text) => {
      await api(`/admin/papers/${paper.id}/status`, { method: 'PATCH', body: { status: override, reason: text } })
      notify('Paper status changed.')
      setOverride('')
      reload()
    },
  })
  const addNote = async (e) => {
    e.preventDefault()
    if (!note.trim()) return
    setNoteState({ saving: true, error: '' })
    try {
      await api(`/moderation/papers/${paper.id}/notes`, { method: 'POST', body: { body: note } })
      setNote('')
      setNoteState({ saving: false, error: '' })
      reload()
    } catch (err) {
      setNoteState({ saving: false, error: err.message })
    }
  }
  const { actions } = paper
  const summary = paper.peer_summary
  return (
    <div className="console-paper">
      <button type="button" className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back to papers</button>
      <section className={`panel console-phero ps-${paper.status}`}>
        <div className="console-phero-top">
          <span className="console-pcard-mark console-phero-mark"><Article size={22} weight="duotone" /></span>
          <div className="console-phero-kicker">
            <StatusTag status={paper.status} round={paper.round} />
            <span>{paper.domain}</span>
          </div>
          {paper.status === 'published' && <SiteLink className="console-uhero-link" to={`/articles/${paper.id}`} aria-label="View public page" title="View public page"><ArrowSquareOut size={17} /></SiteLink>}
        </div>
        <h2>{paper.title}</h2>
        <p className="console-phero-by">By {paper.authors.map((a) => a.name).join(', ')}{admin && paper.submitter_email ? <small>{paper.submitter_email}</small> : null}</p>
        {paper.rejection_reason && paper.status === 'rejected' && <p className="console-uhero-note"><XCircle size={15} /> <span>{paper.rejection_reason}</span></p>}
        {paper.revision_note && paper.status === 'revision_requested' && <p className="console-uhero-note is-warn"><ArrowsClockwise size={15} /> <span>{paper.revision_note}</span></p>}
        <dl className="console-uhero-stats">
          <div><dt>Round</dt><dd>{paper.round}</dd></div>
          <div><dt>Reviews</dt><dd>{summary.count}</dd></div>
          <div><dt>Rating</dt><dd>{summary.overall ?? '-'}</dd></div>
          <div><dt>{paper.resubmitted_at ? 'Revised' : 'Submitted'}</dt><dd className="is-date">{new Date(paper.resubmitted_at ?? paper.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</dd></div>
        </dl>
        {(actions.start_review || actions.approve || actions.request_revision || actions.reject || actions.release) && (
          <div className="console-uhero-actions">
            {actions.start_review && <button type="button" className="btn btn-primary btn-sm" onClick={() => decide('start-review')}><Play size={15} /> Start review</button>}
            {actions.approve && <button type="button" className={`btn btn-sm ${actions.start_review ? 'btn-secondary' : 'btn-primary'}`} onClick={() => decide('approve')}><CheckCircle size={15} /> Approve</button>}
            {actions.request_revision && <button type="button" className="btn btn-secondary btn-sm" onClick={() => decide('request-revision')}><ArrowsClockwise size={15} /> Request changes</button>}
            {actions.reject && <button type="button" className="btn btn-ghost btn-danger btn-sm" onClick={() => decide('reject')}><XCircle size={15} /> Reject</button>}
            {actions.release && <button type="button" className="btn btn-ghost btn-sm" onClick={() => decide('release')}><ArrowUUpLeft size={15} /> Return to queue</button>}
          </div>
        )}
      </section>
      {paper.is_own && <p className="notice">You wrote or co-authored this paper, so you cannot moderate it.</p>}
      <div className="console-paper-grid">
        <div className="console-paper-main">
          <SimilarPapers papers={paper.similar} onOpenPaper={onOpenPaper} />
          <section className="panel review-section">
            <h3>Abstract</h3>
            <ExpandableText text={paper.abstract} lines={8} className="review-abstract" />
            {paper.tags?.length > 0 && <div className="tag-row">{paper.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>}
            {paper.doi && <p className="muted-sm">DOI: {paper.doi}</p>}
            {paper.additional_notes && <><h3>Notes from the author</h3><p className="pre">{paper.additional_notes}</p></>}
            <h3>Document</h3>
            <PdfAttachment paperId={paper.id} filename={paper.pdf_filename} size={paper.pdf_size} title={paper.title} />
          </section>
          <section className="panel review-section">
            <h3>Peer reviews (round {paper.round})</h3>
            {summary.count ? (
              <>
                <p className="muted-sm">{summary.count} review{summary.count === 1 ? '' : 's'} · average {summary.overall ?? '-'} / 5 · {summary.recommendations.accept} accept, {summary.recommendations.minor_revision + summary.recommendations.major_revision} revision, {summary.recommendations.reject} reject</p>
                <ul className="console-reviews">
                  {paper.peer_reviews.map((review) => (
                    <li key={review.id}>
                      <strong>{review.reviewer_name ?? review.reviewer_label ?? 'Reviewer'} · {review.overall_rating}/5 · {review.recommendation.replace('_', ' ')}</strong>
                      <ExpandableText text={review.comments} lines={4} />
                      {review.confidential_comments && <p className="muted-sm"><Lock size={12} /> Confidential: {review.confidential_comments}</p>}
                    </li>
                  ))}
                </ul>
                <SiteLink className="muted-sm" to={`/reviews/${paper.id}`}>Open the full peer review workspace</SiteLink>
              </>
            ) : <p className="muted-sm">No peer reviews for this round yet.</p>}
          </section>
          <section className="panel review-section">
            <h3>Review history</h3>
            {paper.history.length ? (
              <ol className="console-timeline">
                {paper.history.map((entry) => (
                  <li key={entry.id} className={entry.decision}>
                    <strong>{DECISION_LABEL[entry.decision] ?? entry.decision}</strong>
                    <span className="muted-sm">{entry.actor_name ? `${entry.actor_name}${entry.actor_role ? ` (${ROLE_LABEL[entry.actor_role] ?? entry.actor_role})` : ''} · ` : ''}{formatDateTime(entry.created_at)} · round {entry.round}</span>
                    {entry.comment && <p>{entry.comment}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="muted-sm">No decisions yet.</p>}
          </section>
        </div>
        <aside className="console-paper-side">
          <section className="panel review-section">
            <h3>Verification</h3>
            <dl className="console-utiles is-single">
              <div><UserCircle size={16} /><dt>Assigned to</dt><dd>{paper.assignee_name ?? '-'}</dd></div>
              <div><Play size={16} /><dt>Review started</dt><dd>{paper.review_started_at ? timeAgo(paper.review_started_at) : '-'}</dd></div>
              <div><SealCheck size={16} /><dt>Decided by</dt><dd>{paper.reviewer_name ?? '-'}{paper.reviewed_at ? ` · ${timeAgo(paper.reviewed_at)}` : ''}</dd></div>
              {paper.published_at && <div><CalendarBlank size={16} /><dt>Published</dt><dd>{formatDate(paper.published_at)}{paper.publisher_name ? ` · ${paper.publisher_name}` : ''}</dd></div>}
            </dl>
          </section>
          {admin && (
            <section className="panel review-section">
              <h3>Change status</h3>
              <div className="field">
                <label htmlFor="override-status">New status</label>
                <select id="override-status" value={override} onChange={(e) => setOverride(e.target.value)}>
                  <option value="">Choose a status</option>
                  {STATUS_FILTERS.filter(([value]) => !['all', 'coauthor_check', paper.status].includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!override} onClick={changeStatus}>Change status</button>
            </section>
          )}
          <section className="panel review-section">
            <h3><NotePencil size={16} /> Internal notes</h3>
            {paper.notes.length ? (
              <ul className="console-notes">
                {paper.notes.map((n) => <li key={n.id}><p>{n.body}</p><small>{n.author_name ?? 'Former user'} · {timeAgo(n.created_at)}</small></li>)}
              </ul>
            ) : <p className="muted-sm">No notes yet.</p>}
            {actions.note && (
              <form onSubmit={addNote} className="console-note-form">
                <div className="field">
                  <label htmlFor="new-note">Add a note</label>
                  <textarea id="new-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you check?" />
                </div>
                {noteState.error && <p className="field-error" role="alert">{noteState.error}</p>}
                <button type="submit" className="btn btn-secondary btn-sm" disabled={noteState.saving || !note.trim()}>{noteState.saving ? 'Saving…' : 'Save note'}</button>
              </form>
            )}
          </section>
        </aside>
      </div>
      {dialog}
    </div>
  )
}

function ActivityList({ items }) {
  if (!items?.length) return <p className="muted-sm">No review activity yet.</p>
  return (
    <ul className="console-activity">
      {items.map((item) => (
        <li key={item.id}>
          <span className={`console-dot ${item.decision}`} aria-hidden="true" />
          <div>
            <strong>{DECISION_LABEL[item.decision] ?? item.decision}</strong> <span className="muted-sm">· {formatDateTime(item.created_at)}</span>
            <p>{item.title} <StatusTag status={item.status} /></p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function ModeratorStats({ stats }) {
  return (
    <div className="console-stats">
      <StatCard label="Approved" value={stats.approved} tone="ok" />
      <StatCard label="Rejected" value={stats.rejected} tone="bad" />
      <StatCard label="Changes requested" value={stats.revision_requested} tone="warn" />
      <StatCard label="In progress" value={stats.in_progress} />
      <StatCard label="Decisions, last 30 days" value={stats.decisions_30d} />
    </div>
  )
}

function Shell({ title, kicker, sub, nav, children, toasts }) {
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
  return (
    <div className="page page-wide console">
      <header className="desk-head">
        <p className="desk-kicker">{!isAdminArea() && <span>SNARP</span>}<span>{kicker}</span><span>{today}</span></p>
        <h1>{title}</h1>
        <p className="desk-sub">{sub}</p>
      </header>
      <div className="console-layout">
        {nav}
        <div className="console-main">{children}</div>
      </div>
      {toasts}
    </div>
  )
}

export function AccessDenied({ title, text }) {
  return (
    <div className="page">
      <PageHeader title={title} />
      <div className="panel empty"><Lock size={28} weight="duotone" /><h3>Access restricted</h3><p>{text}</p><Link to="/" className="btn btn-secondary btn-sm">Back to the feed</Link></div>
    </div>
  )
}

export function ModeratorDashboard() {
  const [params, setParams] = useSearchParams()
  const tab = ['queue', 'mine', 'reviewed', 'activity', 'flagged', 'reports'].includes(params.get('tab')) ? params.get('tab') : 'queue'
  const paperId = /^\d+$/.test(params.get('paper') ?? '') ? params.get('paper') : null
  const [notify, toasts] = useToasts()
  const [ask, dialog] = useConfirm()
  const summary = useApi(`/moderation/summary${query({ v: paperId ? 'detail' : tab })}`)
  const activity = useApi(tab === 'activity' ? '/moderation/activity' : null)
  const go = (next) => setParams(query({ tab: next }).slice(1))
  const open = (id) => setParams(query({ tab, paper: id }).slice(1))
  const s = summary.data
  const views = { queue: 'queue', mine: 'mine', reviewed: 'reviewed_by_me' }
  return (
    <Shell
      title="Moderator dashboard" kicker="Reading room" sub="Read each submission, check its claims, and decide whether it is ready for the public shelf." toasts={<>{toasts}{dialog}</>}
      nav={<ConsoleNav label="Moderator sections" active={paperId ? 'queue' : tab} onSelect={go} items={[
        { id: 'queue', label: 'Review queue', short: 'Queue', icon: ClipboardText, badge: s?.pending },
        { id: 'mine', label: 'My reviews', short: 'Mine', icon: Play, badge: s?.mine },
        { id: 'reviewed', label: 'Reviewed by me', short: 'Reviewed', icon: CheckCircle },
        { id: 'activity', label: 'My activity', short: 'Activity', icon: ClockCounterClockwise },
        { id: 'flagged', label: 'Flagged content', icon: ShieldWarning, badge: s?.auto_flags },
        { id: 'reports', label: 'Reports', icon: Flag, badge: s?.post_reports },
      ]} />}
    >
      {paperId ? <PaperReview key={paperId} id={paperId} admin={false} onBack={() => go(tab)} onOpenPaper={open} notify={notify} /> : tab === 'flagged' ? (
        <ModerationFlags notify={notify} ask={ask} onChange={summary.reload} />
      ) : tab === 'reports' ? (
        <ContentReports notify={notify} onChange={summary.reload} />
      ) : (
        <>
          <div className="console-stats">
            <StatCard label="Waiting for a moderator" value={s?.pending} tone="warn" />
            <StatCard label="Under review" value={s?.under_review} />
            <StatCard label="Assigned to you" value={s?.mine} />
            <StatCard label="Approved, not yet published" value={s?.approved} tone="ok" />
            <StatCard label="Your decisions" value={s?.my_decisions} />
          </div>
          {tab === 'activity' ? (
            activity.loading && !activity.data ? <Loading /> : activity.error ? <p className="alert" role="alert">{activity.error}</p> : (
              <>
                <ModeratorStats stats={activity.data} />
                <section className="panel review-section"><h3>Recent decisions</h3><ActivityList items={activity.data.recent} /></section>
              </>
            )
          ) : <PaperList key={tab} admin={false} view={views[tab]} onView={() => {}} onOpen={open} />}
        </>
      )}
    </Shell>
  )
}

function Bars({ data, field, label }) {
  const max = Math.max(1, ...data.map((d) => d[field]))
  return (
    <figure className="console-bars">
      <figcaption>{label}</figcaption>
      <div className="console-bars-plot">
        {data.map((d) => (
          <div key={d.day} className="console-bar" title={`${formatDate(d.day)}: ${d[field]}`}>
            <i style={{ height: `${(d[field] / max) * 100}%` }} />
            <span>{new Date(d.day).getDate()}</span>
          </div>
        ))}
      </div>
      <p className="sr-only">{data.map((d) => `${formatDate(d.day)}: ${d[field]}`).join(', ')}</p>
    </figure>
  )
}

function Overview({ onOpen }) {
  const { data, error, loading } = useApi('/admin/overview')
  if (error) return <p className="alert" role="alert">{error}</p>
  if (loading && !data) return <Loading text="Loading statistics…" />
  const statuses = [
    ['pending', 'Pending', data.papers_pending], ['under_review', 'Under review', data.papers_under_review],
    ['approved', 'Approved', data.papers_approved], ['published', 'Published', data.papers_published],
    ['rejected', 'Rejected', data.papers_rejected], ['revision_requested', 'Changes requested', data.papers_revision_requested],
    ['coauthor_check', 'Co-author check', data.papers_coauthor_check],
  ]
  return (
    <>
      <h2 className="console-h2"><span>01</span> People</h2>
      <div className="console-stats">
        <StatCard label="Registered users" value={data.users_total} />
        <StatCard label="Active users" value={data.users_active} tone="ok" hint="Signed in within 30 days" />
        <StatCard label="Blocked users" value={data.users_blocked} tone="bad" />
        <StatCard label="Moderators" value={data.moderators_total} hint={data.moderators_suspended ? `${data.moderators_suspended} suspended` : undefined} />
        <StatCard label="Unverified" value={data.users_unverified} tone="warn" />
      </div>
      <h2 className="console-h2"><span>02</span> Research papers</h2>
      <div className="console-stats">
        <StatCard label="Total papers" value={data.papers_total} />
        <StatCard label="Pending" value={data.papers_pending} tone="warn" />
        <StatCard label="Under review" value={data.papers_under_review} />
        <StatCard label="Approved" value={data.papers_approved} />
        <StatCard label="Rejected" value={data.papers_rejected} tone="bad" />
        <StatCard label="Published" value={data.papers_published} tone="ok" />
      </div>
      <div className="console-split">
        <section className="panel review-section">
          <h3><span className="desk-mark">03</span> Papers by status</h3>
          <div className="console-stack-bar" role="img" aria-label={statuses.map(([, l, n]) => `${l} ${n}`).join(', ')}>
            {statuses.filter(([, , n]) => n > 0).map(([key, l, n]) => <i key={key} className={key} style={{ flexGrow: n }} title={`${l}: ${n}`} />)}
          </div>
          <ul className="console-legend">
            {statuses.map(([key, l, n]) => <li key={key}><i className={key} aria-hidden="true" />{l} <strong>{n}</strong></li>)}
          </ul>
        </section>
        <section className="panel review-section">
          <h3><span className="desk-mark">04</span> Last 14 days</h3>
          <div className="console-bar-pair">
            <Bars data={data.daily} field="submitted" label="Papers submitted" />
            <Bars data={data.daily} field="signups" label="New accounts" />
          </div>
        </section>
      </div>
      <section className="panel review-section">
        <div className="console-section-head"><h3><span className="desk-mark">05</span> Recent activity</h3><button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen('audit')}>Full audit log</button></div>
        <AuditRows items={data.recent} />
      </section>
      {data.reports_pending > 0 && <p className="notice"><Flag size={15} /> {data.reports_pending} reported post{data.reports_pending === 1 ? '' : 's'} waiting. <button type="button" className="console-link inline" onClick={() => onOpen('reports')}>Review reports</button></p>}
    </>
  )
}

const AUDIT_KIND = [
  ['paper', Article], ['moderator.', ShieldCheck], ['report', Flag], ['post.', Article], ['reel.', Play], ['admin.', Key], ['account.', UserCircle], ['user.', Users],
]
const BAD_ACTION = /(block|delete|reject|remov|suspend|dismiss|withdraw|failed)/
const GOOD_ACTION = /(approv|publish|unblock|reactivat|added|restor|verified)/
function auditIcon(action) {
  const [, Glyph] = AUDIT_KIND.find(([prefix]) => action.startsWith(prefix)) ?? [null, ClipboardText]
  return <Glyph size={17} weight="duotone" />
}
const auditTone = (action) => (BAD_ACTION.test(action) && !/unblock/.test(action) ? 'bad' : GOOD_ACTION.test(action) ? 'ok' : 'neutral')
const humanKey = (key) => key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
const humanValue = (value) => (typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'object' ? JSON.stringify(value) : String(value))
const dayLabel = (iso) => {
  const day = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (day.toDateString() === today.toDateString()) return 'Today'
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

function AuditEntry({ entry, onOpenUser, onOpenPaper }) {
  const [open, setOpen] = useState(false)
  const who = entry.actor_name ?? (entry.actor_id ? 'Deleted user' : 'System')
  const details = Object.entries(entry.details ?? {}).filter(([, v]) => v !== null && v !== '')
  const linkable = ['user', 'paper'].includes(entry.target_type)
  const gone = linkable && !entry.target_name
  const target = entry.target_name ? `${entry.target_name}` : `${gone ? 'Deleted ' : ''}${entry.target_type} #${entry.target_id}`
  const openTarget = gone ? null : entry.target_type === 'user' && onOpenUser ? () => onOpenUser(entry.target_id) : entry.target_type === 'paper' && onOpenPaper ? () => onOpenPaper(entry.target_id) : null
  return (
    <li className={`console-aentry is-${auditTone(entry.action)} ${open ? 'is-open' : ''}`}>
      <button type="button" className="console-aentry-row" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="console-aentry-icon">{auditIcon(entry.action)}</span>
        <span className="console-aentry-main">
          <span className="console-aentry-line"><strong>{who}</strong> {(ACTION_LABEL[entry.action] ?? entry.action).toLowerCase()}</span>
          <small>{target}{entry.actor_name && entry.actor_role ? ` · ${ROLE_LABEL[entry.actor_role] ?? entry.actor_role}` : ''}</small>
        </span>
        <time className="console-aentry-time" dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
        <CaretDown size={14} weight="bold" className="console-aentry-caret" />
      </button>
      {open && (
        <div className="console-aentry-body">
          <dl className="console-aentry-facts">
            <div><dt>When</dt><dd>{formatDateTime(entry.created_at)}</dd></div>
            <div><dt>Action</dt><dd><code>{entry.action}</code></dd></div>
            <div><dt>By</dt><dd>{who}{entry.actor_role ? ` (${ROLE_LABEL[entry.actor_role] ?? entry.actor_role})` : ''}</dd></div>
            <div><dt>Target</dt><dd>{target}{entry.target_name ? <small className="console-aentry-id"> {entry.target_type} #{entry.target_id}</small> : null}</dd></div>
            {details.map(([key, value]) => <div key={key} className={String(humanValue(value)).length > 40 ? 'is-wide' : ''}><dt>{humanKey(key)}</dt><dd>{humanValue(value)}</dd></div>)}
          </dl>
          {openTarget && <button type="button" className="btn btn-secondary btn-sm" onClick={openTarget}><ArrowSquareOut size={14} /> Open {entry.target_type}</button>}
          {gone && <p className="console-aentry-gone">This {entry.target_type} no longer exists.</p>}
        </div>
      )}
    </li>
  )
}

function AuditRows({ items, onOpenUser, onOpenPaper }) {
  if (!items?.length) return <p className="muted-sm">Nothing recorded yet.</p>
  const groups = []
  for (const entry of items) {
    const label = dayLabel(entry.created_at)
    if (groups.at(-1)?.label !== label) groups.push({ label, entries: [] })
    groups.at(-1).entries.push(entry)
  }
  return (
    <div className="console-afeed">
      {groups.map((group) => (
        <section key={group.label} className="console-aday" aria-label={group.label}>
          <h4><span>{group.label}</span><b>{group.entries.length}</b></h4>
          <ol>{group.entries.map((entry) => <AuditEntry key={entry.id} entry={entry} onOpenUser={onOpenUser} onOpenPaper={onOpenPaper} />)}</ol>
        </section>
      ))}
    </div>
  )
}

const LOGIN_EVENT_LABEL = {
  login: 'Signed in', desk_login: 'Signed in to the desk', login_failed: 'Wrong password', desk_failed: 'Desk sign-in refused',
  two_step_failed: 'Wrong two-step code', new_sign_in: 'New device or network', rate_limited: 'Blocked by rate limit',
}
const LOGIN_EVENT_TONE = { login_failed: 'warn', desk_failed: 'bad', two_step_failed: 'bad', new_sign_in: 'warn', rate_limited: 'bad' }

function SecuritySection({ onOpenUser }) {
  const [kind, setKind] = useState('')
  const { data, error, loading, reload } = useApi(`/admin/security${query({ kind })}`)
  if (error) return <p className="alert" role="alert">{error}</p>
  if (loading && !data) return <Loading text="Loading sign-in activity…" />
  const { summary, ips, accounts, recent } = data
  return (
    <section aria-label="Security" className="security-section">
      <h2 className="console-h2"><span>01</span> Last 24 hours</h2>
      <div className="console-stats">
        <StatCard label="Sign-ins" value={summary.logins} tone="ok" />
        <StatCard label="Wrong passwords" value={summary.failed} tone="warn" hint={summary.failing_ips ? `From ${summary.failing_ips} ${summary.failing_ips === 1 ? 'address' : 'addresses'}` : undefined} />
        <StatCard label="Wrong two-step codes" value={summary.two_step_failed} tone="bad" hint="Password was correct" />
        <StatCard label="New devices" value={summary.new_sign_ins} tone="warn" hint="Owner was emailed" />
        <StatCard label="Rate limited" value={summary.rate_limited} tone="bad" />
      </div>
      <div className="security-grid">
        <div>
          <h2 className="console-h2"><span>02</span> Addresses with most failures</h2>
          {ips.length ? (
            <div className="console-table-wrap">
              <table className="console-table">
                <thead><tr><th scope="col">Address</th><th scope="col">Failures</th><th scope="col">Accounts tried</th><th scope="col">Last</th></tr></thead>
                <tbody>{ips.map((row) => (
                  <tr key={row.ip || 'unknown'}>
                    <td data-label="Address"><code>{row.ip || 'Unknown'}</code></td>
                    <td data-label="Failures">{row.failures}</td>
                    <td data-label="Accounts tried">{row.accounts}</td>
                    <td data-label="Last">{timeAgo(row.last_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted-sm">No failed sign-ins today.</p>}
        </div>
        <div>
          <h2 className="console-h2"><span>03</span> Accounts with most failures</h2>
          {accounts.length ? (
            <div className="console-table-wrap">
              <table className="console-table">
                <thead><tr><th scope="col">Account</th><th scope="col">Failures</th><th scope="col">Last</th></tr></thead>
                <tbody>{accounts.map((row) => (
                  <tr key={row.user_id}>
                    <td data-label="Account"><button type="button" className="link-btn" onClick={() => onOpenUser(row.user_id)}>{row.name}</button><small>{row.email}</small></td>
                    <td data-label="Failures">{row.failures}</td>
                    <td data-label="Last">{timeAgo(row.last_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted-sm">No accounts under attack today.</p>}
        </div>
      </div>
      <h2 className="console-h2"><span>04</span> Recent sign-in activity</h2>
      <div className="console-toolbar">
        <div className="field console-select">
          <label htmlFor="security-kind">Event</label>
          <select id="security-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All events</option>
            {Object.entries(LOGIN_EVENT_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={reload}><ArrowsClockwise size={15} /> Refresh</button>
      </div>
      {recent.length ? (
        <div className="console-table-wrap">
          <table className="console-table">
            <thead><tr><th scope="col">When</th><th scope="col">Event</th><th scope="col">Account</th><th scope="col">Device</th><th scope="col">Address</th></tr></thead>
            <tbody>{recent.map((row) => (
              <tr key={row.id}>
                <td data-label="When">{formatDateTime(row.created_at)}</td>
                <td data-label="Event"><span className={`security-event ${LOGIN_EVENT_TONE[row.kind] ?? ''}`}>{LOGIN_EVENT_LABEL[row.kind] ?? row.kind}</span></td>
                <td data-label="Account">{row.user_id ? <button type="button" className="link-btn" onClick={() => onOpenUser(row.user_id)}>{row.name ?? 'Deleted user'}</button> : <span className="muted-sm">Unknown email</span>}</td>
                <td data-label="Device">{row.device || '-'}</td>
                <td data-label="Address"><code>{row.ip || '-'}</code></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted-sm">Nothing recorded yet.</p>}
    </section>
  )
}

function AuditLog({ onOpenUser, onOpenPaper }) {
  const [action, setAction] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const search = useDebounced(q.trim())
  const { data, error, loading } = useApi(`/admin/audit-logs${query({ action, q: search, page, limit: 30 })}`)
  return (
    <section aria-label="Audit log">
      <div className="console-toolbar console-users-tools">
        <SearchBox value={q} onChange={(value) => { setQ(value); setPage(1) }} placeholder="Search log" label="Search audit log" />
        <div className="field console-select">
          <label htmlFor="audit-action" className="sr-only">Action</label>
          <select id="audit-action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1) }}>
            {AUDIT_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading /> : (
        <>
          <AuditRows items={data?.items} onOpenUser={onOpenUser} onOpenPaper={onOpenPaper} />
          {data && <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />}
        </>
      )}
    </section>
  )
}

function UserDetail({ id, onBack, notify, ask, onOpenPaper }) {
  const { data: user, error, loading, reload } = useApi(`/admin/users/${id}`)
  const [settingPassword, setSettingPassword] = useState(false)
  if (error) return <div><button type="button" className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back to users</button><p className="alert" role="alert">{error}</p></div>
  if (loading && !user) return <Loading text="Loading account…" />
  const moderator = user.role === 'moderator'
  const block = () => ask({
    title: `${moderator ? 'Suspend' : 'Block'} ${user.name}?`,
    body: `They are signed out everywhere and cannot use SNARP until unblocked. Their data and papers are kept.${moderator ? ' Papers they were reviewing go back to the queue.' : ''}`,
    confirmLabel: moderator ? 'Suspend moderator' : 'Block account', tone: 'danger',
    reason: { label: 'Reason', min: 5, max: 500, placeholder: 'Recorded in the audit log.' },
    run: async (reason) => { await api(`/admin/users/${user.id}/block`, { method: 'PATCH', body: { reason } }); notify(`${user.name} was ${moderator ? 'suspended' : 'blocked'}.`); reload() },
  })
  const unblock = () => ask({
    title: `${moderator ? 'Reactivate' : 'Unblock'} ${user.name}?`, body: 'They can sign in again straight away.', confirmLabel: moderator ? 'Reactivate' : 'Unblock',
    reason: { label: 'Reason for restoring', min: 0, max: 500, placeholder: 'Kept in the unblock history.' },
    run: async (reason) => { await api(`/admin/users/${user.id}/unblock`, { method: 'PATCH', body: { reason } }); notify(`${user.name} can sign in again.`); reload() },
  })
  const setRole = (role) => ask({
    title: role === 'moderator' ? `Make ${user.name} a moderator?` : `Remove moderator access from ${user.name}?`,
    body: role === 'moderator' ? 'Moderators can verify, approve and reject papers. They cannot manage users or settings.' : 'They become an Author again. Papers they were reviewing go back to the queue.',
    confirmLabel: role === 'moderator' ? 'Make moderator' : 'Remove moderator', tone: role === 'moderator' ? 'primary' : 'danger',
    run: async () => { await api(`/admin/users/${user.id}/role`, { method: 'PUT', body: { role } }); notify(role === 'moderator' ? `${user.name} is now a moderator.` : `${user.name} is no longer a moderator.`); reload() },
  })
  const admin = user.role === 'admin'
  return (
    <div className="console-user">
      <button type="button" className="back-link" onClick={onBack}><ArrowLeft size={14} /> Back to users</button>
      <section className={`panel console-uhero is-${user.blocked_at ? 'blocked' : user.email_verified_at ? 'active' : 'unverified'}`}>
        <div className="console-uhero-id">
          <span className="console-uhero-ring"><Avatar name={user.name} src={user.avatar_url} size="lg" /></span>
          <div className="console-uhero-name">
            <h2>{user.name}</h2>
            <p>{user.email}</p>
            <div className="tag-row"><RoleTag role={user.role} /><AccountStatus user={user} /></div>
          </div>
          <SiteLink className="console-uhero-link" to={`/users/${user.id}`} aria-label="Public profile" title="Public profile"><ArrowSquareOut size={17} /></SiteLink>
        </div>
        {user.blocked_at && <p className="console-uhero-note"><Prohibit size={15} /> <span>{moderator ? 'Suspended' : 'Blocked'} {formatDate(user.blocked_at)}{user.blocked_by_name ? ` by ${user.blocked_by_name}` : ''}{user.blocked_reason ? `: ${user.blocked_reason}` : ''}</span></p>}
        <dl className="console-uhero-stats">
          <div><dt>Papers</dt><dd>{user.papers.length}</dd></div>
          <div><dt>Posts</dt><dd>{user.post_count}</dd></div>
          <div><dt>Followers</dt><dd>{user.follower_count}</dd></div>
          <div><dt>Sessions</dt><dd>{user.active_sessions}</dd></div>
        </dl>
        {!admin && (
          <div className="console-uhero-actions">
            {user.blocked_at
              ? <button type="button" className="btn btn-secondary btn-sm" onClick={unblock}><LockOpen size={15} /> {moderator ? 'Reactivate' : 'Unblock'}</button>
              : <button type="button" className="btn btn-ghost btn-danger btn-sm" onClick={block}><Lock size={15} /> {moderator ? 'Suspend' : 'Block'}</button>}
            {!moderator && !user.blocked_at && user.email_verified_at && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRole('moderator')}><UserPlus size={15} /> Make moderator</button>}
            {moderator && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRole('author')}><UserMinus size={15} /> Remove moderator</button>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSettingPassword(true)}><Key size={15} /> Set password</button>
          </div>
        )}
      </section>
      {settingPassword && <SetPasswordDialog user={user} onDone={() => notify(`Password updated for ${user.name}. They were signed out everywhere.`)} onClose={() => setSettingPassword(false)} />}
      <div className="console-split">
        <section className="panel review-section">
          <h3>Account</h3>
          <dl className="console-utiles">
            <div><CalendarBlank size={16} /><dt>Joined</dt><dd>{formatDate(user.created_at)}</dd></div>
            <div><EnvelopeSimple size={16} /><dt>Email confirmed</dt><dd>{user.email_verified_at ? formatDate(user.email_verified_at) : 'Not yet'}</dd></div>
            <div><SignIn size={16} /><dt>Last sign-in</dt><dd>{user.last_login_at ? timeAgo(user.last_login_at) : 'Never'}</dd></div>
            <div><Eye size={16} /><dt>Last seen</dt><dd>{user.last_seen_at ? timeAgo(user.last_seen_at) : 'Never'}</dd></div>
            {user.institution && <div className="is-wide"><Buildings size={16} /><dt>Institution</dt><dd>{[user.department, user.institution].filter(Boolean).join(', ')}</dd></div>}
          </dl>
        </section>
        <section className="panel review-section">
          <h3>Papers ({user.papers.length})</h3>
          {user.papers.length ? (
            <ul className="console-mini-list">
              {user.papers.map((p) => (
                <li key={p.id}>
                  <button type="button" className="console-link" onClick={() => onOpenPaper(p.id)}>{p.title}</button>
                  <span><StatusTag status={p.status} round={p.round} /> <small className="muted-sm">{p.coauthored ? 'Co-author · ' : ''}{formatDate(p.created_at)}{p.reviewer_name ? ` · ${p.reviewer_name}` : ''}</small></span>
                </li>
              ))}
            </ul>
          ) : <p className="muted-sm">No papers submitted.</p>}
        </section>
      </div>
      {user.moderation && <section className="panel review-section"><h3>Moderator activity</h3><ModeratorStats stats={user.moderation} /><ActivityList items={user.moderation.recent} /></section>}
      <section className="panel review-section"><h3>Recent account activity</h3><AuditRows items={user.activity} onOpenPaper={onOpenPaper} /></section>
    </div>
  )
}

function UsersSection({ userId, view = 'all', onView, onOpenUser, onBack, notify, ask, onOpenPaper }) {
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const search = useDebounced(q.trim())
  const blocked = view === 'blocked'
  const { data, error, loading } = useApi(userId || blocked ? null : `/admin/users${query({ q: search, role, status, page, limit: PAGE_SIZE })}`)
  if (userId) return <UserDetail id={userId} onBack={onBack} notify={notify} ask={ask} onOpenPaper={onOpenPaper} />
  const switcher = (
    <div className="console-chips console-users-switch" role="group" aria-label="Show">
      <button type="button" className={`chip ${blocked ? '' : 'active'}`} aria-pressed={!blocked} onClick={() => onView('all')}><Users size={14} /> All users</button>
      <button type="button" className={`chip ${blocked ? 'active' : ''}`} aria-pressed={blocked} onClick={() => onView('blocked')}><Prohibit size={14} /> Blocked</button>
    </div>
  )
  if (blocked) return <>{switcher}<SuspendedAccounts notify={notify} ask={ask} /></>
  return (
    <section aria-label="Users">
      {switcher}
      <div className="console-toolbar console-users-tools">
        <SearchBox value={q} onChange={(value) => { setQ(value); setPage(1) }} placeholder="Search users" label="Search users" />
        <div className="field console-select">
          <label htmlFor="user-role" className="sr-only">Role</label>
          <select id="user-role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1) }}>
            <option value="">Role</option>
            {['admin', 'moderator', 'author', 'user'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="field console-select">
          <label htmlFor="user-status" className="sr-only">Status</label>
          <select id="user-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">Status</option>
            <option value="active">Active</option>
            <option value="unverified">Unverified</option>
          </select>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading text="Loading users…" /> : data?.users.length ? (
        <>
          <ul className="console-ucards">{data.users.map((u) => <UserCard key={u.id} user={u} onOpen={onOpenUser} />)}</ul>
          <div className="console-table-wrap console-users-table">
            <table className="console-table">
              <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Papers</th><th scope="col">Joined</th><th scope="col">Last sign-in</th></tr></thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="User">
                      <span className="console-person">
                        <Avatar name={u.name} src={u.avatar_url} size="sm" />
                        <span><button type="button" className="console-link" onClick={() => onOpenUser(u.id)}>{u.name}</button><small>{u.email}</small></span>
                      </span>
                    </td>
                    <td data-label="Role"><RoleTag role={u.role} /></td>
                    <td data-label="Status"><AccountStatus user={u} /></td>
                    <td data-label="Papers">{u.paper_count}</td>
                    <td data-label="Joined">{formatDate(u.created_at)}</td>
                    <td data-label="Last sign-in">{u.last_login_at ? timeAgo(u.last_login_at) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      ) : <Empty title="No users found" text="Try another search or filter." />}
    </section>
  )
}

function ModeratorsSection({ notify, ask, onOpenUser }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [email, setEmail] = useState('')
  const [adding, setAdding] = useState({ saving: false, error: '' })
  const [expanded, setExpanded] = useState(null)
  const search = useDebounced(q.trim())
  const { data, error, loading, reload } = useApi(`/admin/moderators${query({ q: search, status })}`)
  const activity = useApi(expanded ? `/admin/moderators/${expanded}/activity` : null)
  const add = async (e) => {
    e.preventDefault()
    setAdding({ saving: true, error: '' })
    try {
      const user = await api('/admin/moderators', { method: 'POST', body: { email } })
      setEmail('')
      setAdding({ saving: false, error: '' })
      notify(`${user.name} is now a moderator.`)
      reload()
    } catch (err) {
      setAdding({ saving: false, error: err.status === 404 ? 'No account uses that email. Ask them to sign up and confirm their email first.' : err.message })
    }
  }
  const suspend = (m) => ask({
    title: m.blocked_at ? `Reactivate ${m.name}?` : `Suspend ${m.name}?`,
    body: m.blocked_at ? 'They can sign in and review papers again.' : 'They are signed out and cannot use SNARP until reactivated. Papers they were reviewing go back to the queue.',
    confirmLabel: m.blocked_at ? 'Reactivate' : 'Suspend', tone: m.blocked_at ? 'primary' : 'danger',
    reason: m.blocked_at ? undefined : { label: 'Reason', min: 5, max: 500, placeholder: 'Recorded in the audit log.' },
    run: async (reason) => {
      await api(`/admin/users/${m.id}/${m.blocked_at ? 'unblock' : 'block'}`, { method: 'PATCH', body: m.blocked_at ? {} : { reason } })
      notify(m.blocked_at ? `${m.name} was reactivated.` : `${m.name} was suspended.`)
      reload()
    },
  })
  const remove = (m) => ask({
    title: `Remove ${m.name} as moderator?`, body: 'They become an Author again and keep their account. Papers they were reviewing go back to the queue.',
    confirmLabel: 'Remove moderator', tone: 'danger',
    run: async () => { await api(`/admin/users/${m.id}/role`, { method: 'PUT', body: { role: 'author' } }); notify(`${m.name} is no longer a moderator.`); reload() },
  })
  return (
    <section aria-label="Moderators">
      <form className="panel console-add" onSubmit={add}>
        <div className="field">
          <label htmlFor="mod-email">Add a moderator</label>
          <input id="mod-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email of a registered, confirmed account" aria-invalid={!!adding.error} aria-describedby="mod-email-help" />
          <small id="mod-email-help" className="muted-sm">The person must already have a SNARP account. No new account or password is created.</small>
        </div>
        <button type="submit" className="btn btn-primary" disabled={adding.saving}><UserPlus size={16} /> {adding.saving ? 'Adding…' : 'Add moderator'}</button>
        {adding.error && <p className="field-error" role="alert">{adding.error}</p>}
      </form>
      <div className="console-toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Search moderators" label="Search moderators" />
        <div className="field console-select">
          <label htmlFor="mod-status">Status</label>
          <select id="mod-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading text="Loading moderators…" /> : data?.length ? (
        <ul className="console-cards">
          {data.map((m) => (
            <li key={m.id} className="panel console-mod">
              <div className="console-mod-head">
                <Avatar name={m.name} src={m.avatar_url} />
                <div>
                  <button type="button" className="console-link" onClick={() => onOpenUser(m.id)}>{m.name}</button>
                  <small className="muted-sm">{m.email}</small>
                </div>
                <AccountStatus user={{ ...m, role: 'moderator' }} />
              </div>
              <dl className="console-mod-stats">
                <div><dt>Approved</dt><dd>{m.approved}</dd></div>
                <div><dt>Rejected</dt><dd>{m.rejected}</dd></div>
                <div><dt>Changes</dt><dd>{m.revision_requested}</dd></div>
                <div><dt>In progress</dt><dd>{m.in_progress}</dd></div>
              </dl>
              <p className="muted-sm">Last action {m.last_action_at ? timeAgo(m.last_action_at) : 'never'}{m.moderator_since ? ` · moderator since ${formatDate(m.moderator_since)}` : ''}</p>
              <div className="console-actions">
                <button type="button" className="btn btn-ghost btn-sm" aria-expanded={expanded === m.id} onClick={() => setExpanded(expanded === m.id ? null : m.id)}><ClockCounterClockwise size={15} /> Activity</button>
                <button type="button" className={`btn btn-sm ${m.blocked_at ? 'btn-secondary' : 'btn-ghost btn-danger'}`} onClick={() => suspend(m)}>{m.blocked_at ? <><LockOpen size={15} /> Reactivate</> : <><Lock size={15} /> Suspend</>}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(m)}><UserMinus size={15} /> Remove</button>
              </div>
              {expanded === m.id && (activity.loading && !activity.data ? <p className="muted-sm">Loading activity…</p> : <ActivityList items={activity.data?.recent} />)}
            </li>
          ))}
        </ul>
      ) : <Empty title="No moderators yet" text="Add a moderator by email above." />}
    </section>
  )
}

const REPORT_FILTERS = [['pending', 'Pending'], ['under_review', 'Under review'], ['verified', 'Verified'], ['rejected', 'Rejected'], ['resolved', 'Resolved'], ['all', 'All']]
const REPORT_TYPES = [['all', 'Posts and reels'], ['post', 'Posts'], ['reel', 'Reels']]
const OFFICIAL_WARNING = 'Your content has been removed because it was found to violate our copyright and content ownership policies. Repeated violations may result in permanent account suspension.'

function ReportStatus({ status }) {
  return <span className={`report-status report-status-${status}`}>{REPORT_STATUS_LABEL[status] ?? status}</span>
}

function EvidenceList({ items, notify }) {
  const open = async (item) => {
    const tab = window.open('', '_blank')
    try {
      const blob = await apiBlob(`/moderation/report-evidence/${item.id}`)
      const url = URL.createObjectURL(blob)
      if (tab) tab.location.href = url
      else window.location.assign(url)
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (err) {
      tab?.close()
      notify(err.message, 'error')
    }
  }
  if (!items.length) return <p className="muted-sm">No evidence attached.</p>
  return (
    <ul className="console-evidence">
      {items.map((item) => (
        <li key={item.id}>
          {item.kind === 'link'
            ? <a href={item.url} target="_blank" rel="noopener noreferrer nofollow"><LinkSimple size={14} /> {item.url}</a>
            : <button type="button" onClick={() => open(item)}>{item.mime === 'application/pdf' ? <FilePdf size={14} /> : <ImageSquare size={14} />} {item.file_name} <span className="muted-sm">{Math.max(1, Math.round(item.size / 1024))} KB</span></button>}
        </li>
      ))}
    </ul>
  )
}

function ReportHistory({ userId, onClose }) {
  const ref = useRef(null)
  const { data, error, loading } = useApi(`/moderation/users/${userId}/report-history`)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  return (
    <dialog ref={ref} className="console-dialog console-history" aria-labelledby="report-history-title" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="console-history-head">
        <h2 id="report-history-title">{data ? `${data.user.name}: report history` : 'Report history'}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}><XCircle size={15} /> Close</button>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <p className="muted-sm">Loading…</p> : data && (
        <>
          <dl className="console-report-facts">
            <div><dt>Account</dt><dd>{data.user.email} · {SITE_ROLE_LABEL[data.user.role] ?? data.user.role}</dd></div>
            <div><dt>Verified reports</dt><dd>{data.user.verified_reports} of {data.threshold} from different members</dd></div>
            <div><dt>Status</dt><dd>{data.user.blocked_at ? `Suspended ${formatDate(data.user.blocked_at)}` : 'Active'}</dd></div>
          </dl>
          <h3>Reports against this account</h3>
          {data.reports.length ? (
            <ul className="console-history-list">
              {data.reports.map((r) => (
                <li key={r.id}>
                  <ReportStatus status={r.status} /> <strong>{REPORT_REASON_LABEL[r.category] ?? r.category}</strong> on a {r.content_type} · by {r.reporter_name} · {formatDate(r.created_at)}
                  {r.content_removed_at && <span className="muted-sm"> · content removed</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted-sm">None.</p>}
          <h3>Warnings</h3>
          {data.warnings.length ? (
            <ul className="console-history-list">
              {data.warnings.map((w) => <li key={w.id}>{formatDate(w.created_at)} · {w.content_removed ? 'Content removed' : 'Warning only'} · by {w.issued_by_name ?? 'a deleted account'}</li>)}
            </ul>
          ) : <p className="muted-sm">None.</p>}
          <h3>Suspensions</h3>
          {data.suspensions.length ? (
            <ul className="console-history-list">
              {data.suspensions.map((s) => (
                <li key={s.id}>
                  {formatDate(s.suspended_at)} · {s.kind === 'copyright_auto' ? 'Automatic, copyright' : `Manual by ${s.suspended_by_name ?? 'admin'}`} · {s.reason}
                  {s.restored_at && <span className="muted-sm"> · restored {formatDate(s.restored_at)} by {s.restored_by_name ?? 'admin'}{s.restore_reason ? `: ${s.restore_reason}` : ''}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted-sm">None.</p>}
        </>
      )}
    </dialog>
  )
}

function ContentReports({ notify, onChange }) {
  const [status, setStatus] = useState('pending')
  const [type, setType] = useState('all')
  const [page, setPage] = useState(1)
  const [history, setHistory] = useState(null)
  const [ask, dialog] = useConfirm()
  const summary = useApi('/moderation/reports/summary')
  const { data, error, loading, reload } = useApi(`/moderation/reports${query({ status, type, page })}`)
  const refresh = () => { reload(); summary.reload(); onChange?.() }
  const s = summary.data
  const act = async (report, action, note = '') => {
    const result = await api(`/moderation/reports/${report.id}/${action}`, { method: 'POST', body: { note } })
    const done = { review: 'Review started. The reporter was told.', verify: 'Report verified.', reject: 'Report rejected.', remove: 'Content removed and the uploader was warned.', warn: 'Warning sent to the uploader.' }[action]
    notify(result.accountSuspended ? `${done} ${report.reported_user_name}'s account reached ${result.verifiedReports} verified reports and was suspended.` : done)
    refresh()
  }
  const run = (report, action) => async (note) => act(report, action, note)
  const verify = (report) => ask({
    title: 'Mark this report as verified?',
    body: `This counts against ${report.reported_user_name}. At ${s?.threshold ?? 5} verified reports from different members the account is suspended automatically.`,
    confirmLabel: 'Mark as verified', reason: { label: 'Note', min: 0, max: 1000, placeholder: 'What you checked. Kept in the moderation record.' }, run: run(report, 'verify'),
  })
  const reject = (report) => ask({
    title: 'Reject this report?', body: 'The reporter is told the content did not break the rules. It does not count against the uploader.',
    confirmLabel: 'Reject report', tone: 'danger', reason: { label: 'Note', min: 0, max: 1000, placeholder: 'Why it is not a violation.' }, run: run(report, 'reject'),
  })
  const remove = (report) => ask({
    title: `Remove this ${report.content_type}?`,
    body: `The report is marked as verified, the ${report.content_type} is deleted for everyone and ${report.reported_user_name} gets this warning: "${OFFICIAL_WARNING}"`,
    confirmLabel: `Remove ${report.content_type}`, tone: 'danger', reason: { label: 'Extra note to the uploader', min: 0, max: 1000, placeholder: 'Added below the official warning.' }, run: run(report, 'remove'),
  })
  const warn = (report) => ask({
    title: `Send an official warning to ${report.reported_user_name}?`, body: 'They get a notification and an email. The content stays up.',
    confirmLabel: 'Send warning', reason: { label: 'Note to the uploader', min: 0, max: 1000, placeholder: 'Added below the official warning.' }, run: run(report, 'warn'),
  })
  const startReview = async (report) => { try { await act(report, 'review') } catch (err) { notify(err.message, 'error') } }
  return (
    <section aria-label="Report management" className="console-reports">
      <div className="console-stats">
        <StatCard label="Total reports" value={s?.total} />
        <StatCard label="Pending" value={s?.pending} tone="warn" />
        <StatCard label="Under review" value={s?.under_review} />
        <StatCard label="Verified" value={s?.verified} tone="ok" />
        <StatCard label="Rejected" value={s?.rejected} />
        <StatCard label="Flagged accounts" value={s?.flagged_accounts} tone="warn" hint="2 or more verified reports" />
      </div>
      {s?.flagged?.length > 0 && (
        <div className="panel console-flagged">
          <h3>Accounts with several verified reports</h3>
          <ul>
            {s.flagged.map((u) => (
              <li key={u.id}>
                <span><strong>{u.name}</strong> <span className="muted-sm">{u.email}</span></span>
                <span className="console-flagged-count">{u.verified_reports} of {s.threshold}</span>
                <span className="muted-sm">{u.warnings} {u.warnings === 1 ? 'warning' : 'warnings'}</span>
                {u.blocked_at ? <span className="tag tag-danger">Suspended</span> : <span />}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistory(u.id)}><ClockCounterClockwise size={15} /> History</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="console-report-filters">
        <div className="console-chips" role="group" aria-label="Filter by status">
          {REPORT_FILTERS.map(([id, label]) => (
            <button key={id} type="button" className={`chip ${status === id ? 'active' : ''}`} aria-pressed={status === id} onClick={() => { setStatus(id); setPage(1) }}>{label}</button>
          ))}
        </div>
        <div className="console-chips" role="group" aria-label="Filter by content">
          {REPORT_TYPES.map(([id, label]) => (
            <button key={id} type="button" className={`chip ${type === id ? 'active' : ''}`} aria-pressed={type === id} onClick={() => { setType(id); setPage(1) }}>{label}</button>
          ))}
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading /> : data?.reports.length ? (
        <>
          <ul className="console-cards console-cards-wide">
            {data.reports.map((r) => {
              const open = ['pending', 'under_review'].includes(r.status)
              const contentLink = r.content_gone ? null : r.content_type === 'post' ? `/post/${r.post_id}` : `/reels?reel=${r.reel_id}`
              return (
                <li key={r.id} className="panel console-report console-content-report">
                  <div className="console-report-top">
                    <span className="tag">{REPORT_REASON_LABEL[r.category] ?? r.category}</span>
                    <span className="muted-sm">{r.content_type === 'reel' ? 'Reel' : 'Post'} · submitted {formatDate(r.created_at)} · {timeAgo(r.created_at)}</span>
                    <ReportStatus status={r.status} />
                  </div>
                  <dl className="console-report-facts">
                    <div><dt>Reporter</dt><dd>{r.reporter_name} <span className="muted-sm">{r.reporter_email}</span></dd></div>
                    <div>
                      <dt>Reported user</dt>
                      <dd>
                        {r.reported_user_name ?? 'Deleted account'} <span className="muted-sm">{r.reported_user_email}</span>
                        {r.reported_user_id && <span className="muted-sm"> · {r.owner_verified_reports} of {s?.threshold ?? 5} verified · {r.owner_warnings} {r.owner_warnings === 1 ? 'warning' : 'warnings'}</span>}
                        {r.reported_user_blocked_at && <> <span className="tag tag-danger">Suspended</span></>}
                      </dd>
                    </div>
                    {r.report_count > 1 && <div><dt>Reports on this {r.content_type}</dt><dd>{r.report_count}</dd></div>}
                  </dl>
                  <div className="console-report-content">
                    {r.content_type === 'reel' && r.content_preview_url && <img src={r.content_preview_url} alt="" loading="lazy" />}
                    {r.content_type === 'post' && r.content_image_id && !r.content_gone && <img src={`/api/images/${r.content_image_id}`} alt="" loading="lazy" />}
                    <div>
                      {r.content_text ? <ExpandableText text={r.content_text} lines={3} /> : <p className="muted-sm">No text.</p>}
                      {contentLink ? <SiteLink to={contentLink}>Open reported {r.content_type}</SiteLink> : <p className="muted-sm">{r.content_removed_at ? `Removed ${formatDate(r.content_removed_at)}` : 'Deleted by its author'}</p>}
                    </div>
                  </div>
                  <blockquote>{r.description}</blockquote>
                  {r.original_url && <p className="console-report-original">Original: <a href={r.original_url} target="_blank" rel="noopener noreferrer nofollow">{r.original_url}</a></p>}
                  <div>
                    <p className="console-report-label">Evidence</p>
                    <EvidenceList items={r.evidence} notify={notify} />
                  </div>
                  {(r.reviewer_name || r.decided_by_name || r.decision_note || r.author_message) && (
                    <p className="console-report-outcome">
                      {r.reviewer_name && <span>Reviewed by {r.reviewer_name}{r.review_started_at ? ` · ${timeAgo(r.review_started_at)}` : ''}</span>}
                      {r.decided_by_name && <span>Decided by {r.decided_by_name}{r.decided_at ? ` · ${formatDate(r.decided_at)}` : ''}</span>}
                      {r.decision_note && <span>Note: {r.decision_note}</span>}
                      {r.author_message && <span>Note to uploader: {r.author_message}</span>}
                      {r.warned && <span>Official warning sent</span>}
                    </p>
                  )}
                  <div className="console-actions">
                    {r.status === 'pending' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => startReview(r)}><Play size={15} /> Review report</button>}
                    {open && <button type="button" className="btn btn-secondary btn-sm" onClick={() => verify(r)}><SealCheck size={15} /> Mark as verified</button>}
                    {open && <button type="button" className="btn btn-ghost btn-sm" onClick={() => reject(r)}><XCircle size={15} /> Reject report</button>}
                    {(open || r.status === 'verified') && !r.content_gone && <button type="button" className="btn btn-ghost btn-danger btn-sm" onClick={() => remove(r)}><Trash size={15} /> Remove content</button>}
                    {r.status !== 'rejected' && !r.warned && r.reported_user_id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => warn(r)}><Warning size={15} /> Issue warning</button>}
                    {r.reported_user_id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistory(r.reported_user_id)}><ClockCounterClockwise size={15} /> User report history</button>}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      ) : <Empty title="No reports" text={status === 'pending' ? 'New reports about posts and reels will appear here.' : 'Nothing matches this filter.'} />}
      {dialog}
      {history && <ReportHistory userId={history} onClose={() => setHistory(null)} />}
    </section>
  )
}

function SuspendedAccounts({ notify, ask }) {
  const { data, error, loading, reload } = useApi('/admin/suspensions')
  const unblock = (u) => ask({
    title: `Unblock ${u.name}?`,
    body: 'They can sign in, post and upload again straight away. Their earlier verified reports stop counting toward a new suspension.',
    confirmLabel: 'Unblock account',
    reason: { label: 'Reason for restoring', min: 0, max: 500, placeholder: 'Kept in the unblock history.' },
    run: async (reason) => { await api(`/admin/users/${u.id}/unblock`, { method: 'PATCH', body: { reason } }); notify(`${u.name} can sign in again.`); reload() },
  })
  if (loading && !data) return <Loading />
  if (error) return <p className="alert" role="alert">{error}</p>
  return (
    <section aria-label="Suspended accounts" className="console-reports">
      {data.suspended.length ? (
        <ul className="console-cards console-cards-wide">
          {data.suspended.map((u) => (
            <li key={u.id} className="panel console-report">
              <div className="console-report-top">
                <span className={`tag ${u.kind === 'copyright' ? 'tag-danger' : ''}`}>{u.kind === 'copyright' ? 'Automatic, copyright' : 'Manual'}</span>
                <span className="muted-sm">Suspended {formatDate(u.suspended_at)}{u.suspended_by_name ? ` by ${u.suspended_by_name}` : ''}</span>
              </div>
              <dl className="console-report-facts">
                <div><dt>Account</dt><dd><strong>{u.name}</strong> <span className="muted-sm">{u.email} · {SITE_ROLE_LABEL[u.role] ?? u.role}</span></dd></div>
                <div><dt>Verified reports</dt><dd>{u.verified_reports} of {data.threshold}</dd></div>
                <div><dt>Warnings</dt><dd>{u.warnings}</dd></div>
                <div><dt>Reason</dt><dd>{u.reason ?? 'Not recorded'}</dd></div>
              </dl>
              <div className="console-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => unblock(u)}><LockOpen size={15} /> Unblock account</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty title="No suspended accounts" text="Accounts suspended automatically or by an admin appear here." />}
      <div className="panel console-flagged">
        <h3>Unblock history</h3>
        {data.restored.length ? (
          <ul className="console-history-list">
            {data.restored.map((h) => (
              <li key={h.id}><strong>{h.name}</strong> <span className="muted-sm">{h.email}</span> · restored {formatDate(h.restored_at)} by {h.restored_by_name ?? 'admin'}{h.restore_reason ? `: ${h.restore_reason}` : ''}</li>
            ))}
          </ul>
        ) : <p className="muted-sm">No accounts have been unblocked yet.</p>}
      </div>
    </section>
  )
}

const REPORT_REASON = { duplicate: 'Duplicate', plagiarism: 'Plagiarised', other: 'Other problem' }

function StatusChips({ status, onChange }) {
  return (
    <div className="console-chips" role="group" aria-label="Filter reports">
      {[['pending', 'Pending'], ['reviewed', 'Resolved'], ['dismissed', 'Dismissed']].map(([id, label]) => (
        <button key={id} type="button" className={`chip ${status === id ? 'active' : ''}`} aria-pressed={status === id} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  )
}

function PaperReports({ notify, onOpenPaper }) {
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useApi(`/admin/paper-reports${query({ status, page })}`)
  const decide = async (report, decision) => {
    try {
      await api(`/admin/paper-reports/${report.id}/${decision}`, { method: 'PATCH' })
      notify(decision === 'reviewed' ? 'Report marked as resolved.' : 'Report dismissed.')
      reload()
    } catch (err) {
      notify(err.message, 'error')
    }
  }
  return (
    <section aria-label="Reported papers">
      <StatusChips status={status} onChange={(next) => { setStatus(next); setPage(1) }} />
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !data ? <Loading /> : data?.reports.length ? (
        <>
          <ul className="console-cards console-cards-wide">
            {data.reports.map((r) => (
              <li key={r.id} className="panel console-report">
                <p>
                  <span className="security-event warn">{REPORT_REASON[r.reason]}</span>{' '}
                  <strong>{r.reporter_name}</strong> reported <button type="button" className="console-link" onClick={() => onOpenPaper(r.paper_id)}>{r.paper_title}</button>
                  <span className="muted-sm"> by {r.paper_submitter} · {timeAgo(r.created_at)}{r.report_count > 1 ? ` · ${r.report_count} reports on this paper` : ''}</span>
                </p>
                {r.details && <blockquote>{r.details}</blockquote>}
                <dl className="console-report-facts">
                  {r.original_paper_id && (
                    <div>
                      <dt>Original named</dt>
                      <dd>
                        <button type="button" className="console-link" onClick={() => onOpenPaper(r.original_paper_id)}>{r.original_title}</button>
                        <small>{r.original_submitter} · submitted {formatDate(r.original_created_at)}{r.original_created_at > r.paper_created_at ? ' (after the reported paper)' : ''}</small>
                      </dd>
                    </div>
                  )}
                  {r.original_url && <div><dt>Original named</dt><dd><a href={r.original_url} target="_blank" rel="noreferrer noopener">{r.original_url}</a></dd></div>}
                  {r.original_paper_id && (
                    <div><dt>Text overlap with it</dt><dd>{r.original_score == null ? 'Not measured (no readable text)' : overlap(r.original_score)}</dd></div>
                  )}
                  {r.closest_match && r.closest_match.id !== Number(r.original_paper_id) && (
                    <div><dt>Closest match on SNARP</dt><dd><button type="button" className="console-link" onClick={() => onOpenPaper(r.closest_match.id)}>{r.closest_match.title}</button> <small>{overlap(r.closest_match.score)} text overlap</small></dd></div>
                  )}
                  {!r.closest_match && !r.original_paper_id && <div><dt>On SNARP</dt><dd>No paper with similar text found</dd></div>}
                  {r.decided_by_name && <div><dt>Decided</dt><dd>{r.decided_by_name} · {formatDateTime(r.decided_at)}</dd></div>}
                </dl>
                <div className="console-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenPaper(r.paper_id)}>Open reported paper</button>
                  {status === 'pending' && <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => decide(r, 'reviewed')}><CheckCircle size={15} /> Resolve</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => decide(r, 'dismissed')}><XCircle size={15} /> Dismiss</button>
                  </>}
                </div>
              </li>
            ))}
          </ul>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      ) : <Empty title="No reports" text="Papers reported by readers will appear here." />}
    </section>
  )
}

function ReportsSection({ notify, ask, onOpenPaper }) {
  const [kind, setKind] = useState('flagged')
  return (
    <>
      <div className="papers-tabs console-report-kind" role="tablist" aria-label="Report type">
        {[['flagged', 'Flagged content'], ['papers', 'Papers'], ['posts', 'Posts and reels']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} className={kind === id ? 'active' : ''} onClick={() => setKind(id)}>{label}</button>
        ))}
      </div>
      {kind === 'flagged' ? <ModerationFlags notify={notify} ask={ask} /> : kind === 'papers' ? <PaperReports notify={notify} onOpenPaper={onOpenPaper} /> : <ContentReports notify={notify} />}
    </>
  )
}

const ADMIN_TABS = ['overview', 'users', 'moderators', 'papers', 'audit', 'reports', 'security']

export function AdminDashboard({ settings = null }) {
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab = requested === 'suspended' ? 'users' : ADMIN_TABS.includes(requested) || (settings && requested === 'settings') ? requested : 'overview'
  const usersView = requested === 'suspended' || params.get('view') === 'blocked' ? 'blocked' : 'all'
  const paperId = /^\d+$/.test(params.get('paper') ?? '') ? params.get('paper') : null
  const userId = /^\d+$/.test(params.get('user') ?? '') ? params.get('user') : null
  const view = STATUS_FILTERS.some(([id]) => id === params.get('status')) ? params.get('status') : 'all'
  const [notify, toasts] = useToasts()
  const [ask, dialog] = useConfirm()
  const go = (next, extra = {}) => setParams(query({ tab: next, ...extra }).slice(1))
  return (
    <Shell
      title="Super Admin" kicker="Daily report" sub="Everything that happens on SNARP passes across this desk: people, moderators, papers and the record of who did what." toasts={<>{toasts}{dialog}</>}
      nav={<ConsoleNav label="Admin sections" active={tab} onSelect={(next) => go(next)} items={[
        { id: 'overview', label: 'Overview', icon: SquaresFour, dock: true },
        { id: 'users', label: 'Users', icon: Users, dock: true },
        { id: 'moderators', label: 'Moderators', short: 'Mods', icon: ShieldCheck },
        { id: 'papers', label: 'Research papers', short: 'Papers', icon: Article, dock: true },
        { id: 'audit', label: 'Audit log', short: 'Audit', icon: ClockCounterClockwise },
        { id: 'reports', label: 'Reports', icon: Flag, dock: true },
        { id: 'security', label: 'Security', icon: ShieldWarning },
      ]} />}
    >
      {tab === 'overview' && <Overview onOpen={go} />}
      {tab === 'users' && <UsersSection key={userId ?? usersView} userId={userId} view={usersView} onView={(next) => go('users', next === 'blocked' ? { view: 'blocked' } : {})} onOpenUser={(id) => go('users', { user: id })} onBack={() => go('users')} notify={notify} ask={ask} onOpenPaper={(id) => go('papers', { paper: id })} />}
      {tab === 'moderators' && <ModeratorsSection notify={notify} ask={ask} onOpenUser={(id) => go('users', { user: id })} />}
      {tab === 'papers' && (paperId
        ? <PaperReview key={paperId} id={paperId} admin onBack={() => go('papers', { status: view === 'all' ? '' : view })} onOpenPaper={(next) => go('papers', { paper: next })} notify={notify} />
        : <PaperList key={view} admin view={view} filters={STATUS_FILTERS} onView={(next) => go('papers', { status: next === 'all' ? '' : next })} onOpen={(id) => go('papers', { status: view === 'all' ? '' : view, paper: id })} />)}
      {tab === 'audit' && <AuditLog onOpenUser={(id) => go('users', { user: id })} onOpenPaper={(id) => go('papers', { paper: id })} />}
      {tab === 'reports' && <ReportsSection notify={notify} ask={ask} onOpenPaper={(next) => go('papers', { paper: next })} />}
      {tab === 'suspended' && <SuspendedAccounts notify={notify} ask={ask} />}
      {tab === 'security' && <SecuritySection onOpenUser={(id) => go('users', { user: id })} />}
      {tab === 'settings' && settings}
    </Shell>
  )
}
