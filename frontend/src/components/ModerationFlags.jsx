import { useCallback, useEffect, useState } from 'react'
import {
  ArrowsClockwise, CheckCircle, Prohibit, Sparkle, Trash, Warning, XCircle,
} from '@phosphor-icons/react'
import { api } from '../api'
import { timeAgo } from '../format'

const CATEGORY_LABEL = {
  spam: 'Spam',
  abusive: 'Abusive content',
  suspicious_submission: 'Suspicious submission',
  inappropriate_comment: 'Inappropriate comment',
  mixed: 'Multiple concerns',
}

const TARGET_LABEL = {
  post: 'Post',
  comment: 'Post comment',
  paper_comment: 'Paper comment',
  reel_comment: 'Reel comment',
  paper: 'Research paper',
  reel: 'Reel',
}

const SEVERITY_LABEL = {
  low: 'Low Risk',
  medium: 'Medium Risk',
  high: 'High Risk',
  critical: 'Critical Risk',
}

function formatDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

const STATUS_TABS = [
  ['pending', 'Pending'],
  ['escalated', 'Escalated'],
  ['reviewed', 'Reviewed'],
  ['actioned', 'Actioned'],
  ['dismissed', 'Dismissed'],
  ['all', 'All'],
]

const REC_LABEL = {
  approve: 'Approve',
  review: 'Review closely',
  warn: 'Warn author',
  reject: 'Reject & remove',
  remove: 'Remove',
  escalate: 'Escalate to Admin',
}

export default function ModerationFlags({ notify, ask, onChange }) {
  const [status, setStatus] = useState('pending')
  const [category, setCategory] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [targetType, setTargetType] = useState('all')
  const [page, setPage] = useState(1)
  const [summary, setSummary] = useState(null)
  const [data, setData] = useState({ flags: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [assistingId, setAssistingId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const loadSummary = useCallback(async () => {
    try {
      const res = await api('/moderation/flags/summary')
      setSummary(res)
    } catch {
      // summary is non-blocking; main list surfaces errors
    }
  }, [])

  const loadFlags = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({
        status,
        category,
        severity,
        targetType,
        page: String(page),
        limit: '20',
      })
      const res = await api(`/moderation/flags?${qs}`)
      setData(res)
    } catch (err) {
      setError(err.message || 'Could not load flagged content.')
    } finally {
      setLoading(false)
    }
  }, [status, category, severity, targetType, page])

  useEffect(() => {
    let active = true
    api('/moderation/flags/summary')
      .then((res) => { if (active) setSummary(res) })
      .catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const qs = new URLSearchParams({
      status,
      category,
      severity,
      targetType,
      page: String(page),
      limit: '20',
    })
    api(`/moderation/flags?${qs}`)
      .then((res) => {
        if (!active) return
        setData(res)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load flagged content.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [status, category, severity, targetType, page])

  const refresh = () => {
    loadSummary()
    loadFlags()
    onChange?.()
  }

  const runScan = async () => {
    setScanning(true)
    try {
      const res = await api('/moderation/flags/scan', { method: 'POST' })
      notify?.(`Scanned ${res.scanned} items — ${res.flagged} flagged for review.`)
      setPage(1)
      refresh()
    } catch (err) {
      notify?.(err.message || 'Scan failed.', 'error')
    } finally {
      setScanning(false)
    }
  }

  const generateAssist = async (flag) => {
    setAssistingId(flag.id)
    try {
      const brief = await api(`/moderation/flags/${flag.id}/assist`, { method: 'POST' })
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) => (f.id === flag.id ? { ...f, ai_summary: brief.summary } : f)),
      }))
      notify?.(brief.source === 'ai' ? 'AI moderator summary generated.' : 'Moderator summary updated.')
    } catch (err) {
      notify?.(err.message || 'Could not generate summary.', 'error')
    } finally {
      setAssistingId(null)
    }
  }

  const performAction = async (flag, action, note = '') => {
    setBusyId(flag.id)
    try {
      await api(`/moderation/flags/${flag.id}/${action}`, {
        method: 'POST',
        body: { note },
      })
      const labels = {
        approve: 'Content approved and cleared.',
        reject: 'Content rejected and removed.',
        escalate: 'Flag escalated to Super Admin.',
        dismiss: 'Flag dismissed.',
        warn: 'Warning sent to the author.',
        remove: 'Content removed and author notified.',
      }
      notify?.(labels[action] || 'Updated.')
      refresh()
    } catch (err) {
      notify?.(err.message || 'Action failed.', 'error')
      throw err
    } finally {
      setBusyId(null)
    }
  }

  const confirmAction = (flag, action) => {
    if (!ask) {
      performAction(flag, action).catch(() => {})
      return
    }
    if (action === 'approve') {
      ask({
        title: 'Approve this content?',
        body: 'Clear this flag and keep the content live on SNARP.',
        confirmLabel: 'Approve',
        reason: { label: 'Moderator note (optional)', placeholder: 'Why this content is acceptable…', required: false },
        run: (note) => performAction(flag, 'approve', note),
      })
    } else if (action === 'reject') {
      ask({
        title: 'Reject this content?',
        body: `Remove this ${TARGET_LABEL[flag.target_type]?.toLowerCase() || 'item'} for violating community standards and notify the author.`,
        confirmLabel: 'Reject & remove',
        tone: 'danger',
        reason: { label: 'Moderator note (optional)', placeholder: 'Reason for rejection…', required: false },
        run: (note) => performAction(flag, 'reject', note),
      })
    } else if (action === 'escalate') {
      ask({
        title: 'Escalate to Super Admin?',
        body: 'Send this flag to Super Admins with an alert notification for senior review.',
        confirmLabel: 'Escalate',
        tone: 'warn',
        reason: { label: 'Escalation note (optional)', placeholder: 'Context for the Super Admin…', required: false },
        run: (note) => performAction(flag, 'escalate', note),
      })
    } else if (action === 'dismiss') {
      ask({
        title: 'Dismiss this flag?',
        body: 'Dismiss false positives or low-risk items so they leave the moderation queue.',
        confirmLabel: 'Dismiss flag',
        reason: { label: 'Moderator note (optional)', placeholder: 'Reason for dismissing…', required: false },
        run: (note) => performAction(flag, 'dismiss', note),
      })
    } else if (action === 'warn') {
      ask({
        title: 'Warn the author?',
        body: `Send an official community-standards warning to ${flag.author_name || 'this member'}.`,
        confirmLabel: 'Send warning',
        tone: 'warn',
        reason: { label: 'Moderator note (optional)', placeholder: 'Guidance for the author…', required: false },
        run: (note) => performAction(flag, 'warn', note),
      })
    } else if (action === 'remove') {
      ask({
        title: 'Remove flagged content?',
        body: `Delete this ${TARGET_LABEL[flag.target_type]?.toLowerCase() || 'item'} permanently and notify the author.`,
        confirmLabel: 'Remove content',
        tone: 'danger',
        reason: { label: 'Moderator note (optional)', placeholder: 'Explain why this content was removed…', required: false },
        run: (note) => performAction(flag, 'remove', note),
      })
    }
  }

  const totalPages = Math.max(1, Math.ceil((data.total || 0) / 20))

  return (
    <section className="console-reports" aria-label="Automated moderation queue">
      <div className="console-stats">
        <div className="console-stat">
          <span className="console-stat-label">Total scanned</span>
          <strong>{summary?.total_scanned ?? '—'}</strong>
        </div>
        <div className="console-stat tone-warn">
          <span className="console-stat-label">Total flagged</span>
          <strong>{summary?.total_flagged ?? '—'}</strong>
        </div>
        <div className="console-stat tone-danger">
          <span className="console-stat-label">High / Critical risk</span>
          <strong>{summary?.high_risk ?? summary?.urgent ?? '—'}</strong>
        </div>
        <div className="console-stat">
          <span className="console-stat-label">Approved</span>
          <strong>{summary?.approved ?? '—'}</strong>
        </div>
        <div className="console-stat tone-danger">
          <span className="console-stat-label">Rejected</span>
          <strong>{summary?.rejected ?? '—'}</strong>
        </div>
        <div className="console-stat tone-warn">
          <span className="console-stat-label">Pending review</span>
          <strong>{summary?.pending ?? '—'}</strong>
        </div>
        <div className="console-stat tone-danger">
          <span className="console-stat-label">Escalated</span>
          <strong>{summary?.escalated ?? '—'}</strong>
        </div>
      </div>

      <div className="console-report-filters">
        <div className="console-chips" role="tablist" aria-label="Flag status">
          {STATUS_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={status === id}
              className={status === id ? 'active' : ''}
              onClick={() => { setStatus(id); setPage(1) }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flag-filter-controls">
          <select aria-label="Filter by category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}>
            <option value="all">All categories</option>
            {Object.entries(CATEGORY_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Filter by severity" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1) }}>
            <option value="all">All severities</option>
            {Object.entries(SEVERITY_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Filter by content type" value={targetType} onChange={(e) => { setTargetType(e.target.value); setPage(1) }}>
            <option value="all">All content types</option>
            {Object.entries(TARGET_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <button type="button" className="btn btn-ghost btn-sm" onClick={runScan} disabled={scanning}>
            <ArrowsClockwise size={15} className={scanning ? 'spin' : ''} /> {scanning ? 'Scanning…' : 'Scan recent'}
          </button>
        </div>
      </div>

      {error && <p className="alert" role="alert">{error}</p>}

      {loading ? (
        <p className="muted">Loading flagged content…</p>
      ) : data.flags.length === 0 ? (
        <div className="panel console-empty">
          <h3>No flagged items</h3>
          <p className="muted">
            {status === 'pending'
              ? 'Automated checks found nothing waiting for moderator review.'
              : 'No flags match these filters.'}
          </p>
        </div>
      ) : (
        <div className="flag-list">
          {data.flags.map((flag) => {
            const reasons = Array.isArray(flag.reasons) ? flag.reasons : []
            const canAct = ['pending', 'reviewed', 'escalated'].includes(flag.status)
            const isPaper = flag.target_type === 'paper'
            return (
              <article key={flag.id} className="panel console-report flag-card">
                <div className="console-report-top">
                  <span className={`flag-severity flag-severity-${flag.severity}`}>
                    {SEVERITY_LABEL[flag.severity] || flag.severity} · {flag.score}/100
                  </span>
                  {flag.category && (
                    <span className="flag-pill">{CATEGORY_LABEL[flag.category] || flag.category}</span>
                  )}
                  <span className="flag-pill flag-pill-muted">{TARGET_LABEL[flag.target_type] || flag.target_type}</span>
                  <span className="flag-pill flag-pill-muted">Spam {flag.spam_score ?? 0} · Abuse {flag.abuse_score ?? 0}</span>
                  {flag.confidence_score != null && (
                    <span className="flag-pill flag-pill-muted">Confidence {Math.round(Number(flag.confidence_score) * 100)}%</span>
                  )}
                  {flag.recommendation && (
                    <span className="flag-pill">Rec: {REC_LABEL[flag.recommendation] || flag.recommendation}</span>
                  )}
                  <span className="report-status">{flag.status}</span>
                </div>

                {flag.content_excerpt && (
                  <blockquote>{flag.content_excerpt}</blockquote>
                )}

                <dl className="console-report-facts">
                  <div>
                    <dt>Author</dt>
                    <dd>
                      {flag.author_name || 'Deleted account'}
                      {flag.author_prior_flags > 0 && (
                        <small>{flag.author_prior_flags} prior flag{flag.author_prior_flags === 1 ? '' : 's'}</small>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Created</dt>
                    <dd>
                      {formatDateTime(flag.created_at)}
                      <small>{timeAgo(flag.created_at)}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Source</dt>
                    <dd>
                      {flag.source === 'ai' ? 'AI / NLP classifier' : flag.source === 'manual' ? 'Manual flag' : 'Rule-based fallback'}
                      {flag.model_version && <small>{flag.model_version}</small>}
                    </dd>
                  </div>
                  {flag.escalated_by_name && (
                    <div>
                      <dt>Escalated by</dt>
                      <dd>{flag.escalated_by_name}</dd>
                    </div>
                  )}
                  {flag.reviewed_by_name && (
                    <div>
                      <dt>Reviewed by</dt>
                      <dd>{flag.reviewed_by_name}{flag.resolution ? ` (${flag.resolution})` : ''}</dd>
                    </div>
                  )}
                </dl>

                {reasons.length > 0 && (
                  <div className="flag-reasons">
                    <p className="console-report-label">Detected signals</p>
                    <ul>
                      {reasons.map((r, i) => (
                        <li key={`${r.code || i}`}>
                          <strong>{r.label}</strong>
                          <span className="muted"> (+{r.weight})</span>
                          {r.evidence && <code>{r.evidence}</code>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flag-assist-box">
                  <div className="flag-assist-head">
                    <span><Sparkle size={14} weight="fill" /> Moderator assistant</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => generateAssist(flag)}
                      disabled={assistingId === flag.id}
                    >
                      {assistingId === flag.id ? 'Analyzing…' : 'Refresh AI summary'}
                    </button>
                  </div>
                  <p>{flag.ai_summary || 'Click "Refresh AI summary" to generate a concise triage recommendation.'}</p>
                </div>

                {flag.decision_note && (
                  <p className="console-report-outcome">
                    <strong>Moderator note</strong>
                    <span>{flag.decision_note}</span>
                  </p>
                )}

                {canAct && (
                  <div className="flag-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busyId === flag.id}
                      onClick={() => confirmAction(flag, 'approve')}
                    >
                      <CheckCircle size={15} /> Approve
                    </button>
                    {!isPaper && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId === flag.id}
                        onClick={() => confirmAction(flag, 'reject')}
                      >
                        <Trash size={15} /> Reject
                      </button>
                    )}
                    {flag.status !== 'escalated' && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === flag.id}
                        onClick={() => confirmAction(flag, 'escalate')}
                      >
                        <Warning size={15} /> Escalate
                      </button>
                    )}
                    {flag.author_id && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === flag.id}
                        onClick={() => confirmAction(flag, 'warn')}
                      >
                        <Warning size={15} /> Warn author
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busyId === flag.id}
                      onClick={() => confirmAction(flag, 'dismiss')}
                    >
                      <XCircle size={15} /> Dismiss
                    </button>
                    {isPaper && (
                      <span className="muted flag-paper-hint">
                        <Prohibit size={14} /> Reject suspicious papers in the Research papers tab.
                      </span>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="pager">
          <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="muted">Page {page} of {totalPages}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </section>
  )
}
