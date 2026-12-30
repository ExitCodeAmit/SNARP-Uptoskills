import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Flag } from '@phosphor-icons/react'
import { api } from '../api'
import { timeAgo } from '../format'
import { REPORT_REASON_LABEL, REPORT_STATUS_LABEL } from '../reportReasons'

const STATUS_HINT = {
  pending: 'Waiting for a moderator',
  under_review: 'A moderator is looking at it',
  verified: 'A moderator agreed with your report',
  rejected: 'A moderator decided it does not break the rules',
  resolved: 'Closed by a moderator',
}

export default function MyReports() {
  const [state, setState] = useState({ items: null, page: 1, total: 0, error: '' })
  const [page, setPage] = useState(1)
  useEffect(() => {
    let active = true
    api(`/reports/mine?page=${page}`)
      .then((data) => { if (active) setState((current) => ({ items: page === 1 ? data.reports : [...(current.items ?? []), ...data.reports], page, total: data.total, error: '' })) })
      .catch((err) => { if (active) setState((current) => ({ ...current, items: current.items ?? [], error: err.message })) })
    return () => { active = false }
  }, [page])

  const { items, total, error } = state
  return (
    <section className="panel settings-section my-reports" aria-label="My reports">
      <div className="settings-section-head">
        <h2>Your reports</h2>
        <p>Posts and reels you reported, and what moderators decided. The people you reported are never told it was you.</p>
      </div>
      <div className="settings-fields">
      {error && <p className="alert" role="alert">{error}</p>}
      {items === null ? <p className="muted-sm">Loading your reports…</p> : items.length === 0 ? (
        <p className="my-reports-empty"><Flag size={22} /> You have not reported anything.</p>
      ) : (
        <ul className="my-reports-list">
          {items.map((report) => {
            const link = report.content_gone ? null : report.content_type === 'post' ? `/post/${report.post_id}` : `/reels?reel=${report.reel_id}`
            const text = String(report.content_text ?? '').replace(/\s+/g, ' ').trim()
            return (
              <li key={report.id}>
                <div className="my-reports-head">
                  <strong>{REPORT_REASON_LABEL[report.category] ?? 'Report'}</strong>
                  <span className={`report-status report-status-${report.status}`}>{REPORT_STATUS_LABEL[report.status] ?? report.status}</span>
                </div>
                <p className="my-reports-target">
                  {report.content_type === 'reel' ? 'Reel' : 'Post'} by {report.reported_user_name ?? 'a deleted account'}
                  {text && <> · “{text.slice(0, 90)}{text.length > 90 ? '…' : ''}”</>}
                </p>
                <p className="muted-sm">
                  Sent {timeAgo(report.created_at)} · {STATUS_HINT[report.status]}
                  {report.content_removed_at ? ' · Content removed' : report.content_gone ? ' · No longer on SNARP' : ''}
                  {link && <> · <Link to={link}>View {report.content_type}</Link></>}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      {items && items.length < total && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage((value) => value + 1)}>Show more</button>
      )}
      </div>
    </section>
  )
}
