export const SUSPENSION_THRESHOLD = 5

export const REPORT_CATEGORIES = {
  copyright: 'Copyright infringement',
  pdf_copied: 'My PDF was copied and re-uploaded',
  post_copied: 'My post was copied',
  unauthorized_use: 'Unauthorized use of my content',
  impersonation: 'Impersonation',
  other: 'Other',
}

export const REPORT_STATUSES = ['pending', 'under_review', 'verified', 'rejected', 'resolved']
export const OPEN_STATUSES = ['pending', 'under_review']

export const WARNING_MESSAGE = 'Your content has been removed because it was found to violate our copyright and content ownership policies. Repeated violations may result in permanent account suspension.'
export const SUSPENSION_MESSAGE = 'Your account has been permanently suspended due to repeated verified copyright policy violations. Please contact the platform administrator for further assistance.'

export const EVIDENCE_LIMITS = { files: 3, links: 3, fileBytes: 5 * 1024 * 1024 }

const ACTIONS = {
  review: { from: ['pending'], to: 'under_review' },
  verify: { from: OPEN_STATUSES, to: 'verified' },
  reject: { from: OPEN_STATUSES, to: 'rejected' },
  remove: { from: [...OPEN_STATUSES, 'verified'], to: 'resolved' },
  warn: { from: [...OPEN_STATUSES, 'verified', 'resolved'], to: null },
}

export const reportAction = (action) => ACTIONS[action] ?? null

export function cleanUrl(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return { value: null }
  if (text.length > 500) return { error: 'Links must be 500 characters or fewer' }
  try {
    const url = new URL(text)
    if (!['http:', 'https:'].includes(url.protocol)) return { error: 'Links must start with http:// or https://' }
    return { value: url.toString() }
  } catch {
    return { error: 'Enter a full link, starting with https://' }
  }
}

export function validateReport(body = {}) {
  const category = String(body.category ?? '')
  if (!Object.hasOwn(REPORT_CATEGORIES, category)) return { problem: { status: 400, error: 'Choose why you are reporting this', field: 'category' } }
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (description.length < 10 || description.length > 1000) {
    return { problem: { status: 400, error: 'Describe the problem in 10 to 1,000 characters', field: 'description' } }
  }
  const original = cleanUrl(body.originalUrl)
  if (original.error) return { problem: { status: 400, error: original.error, field: 'originalUrl' } }
  let rawLinks = body.links ?? []
  if (typeof rawLinks === 'string') {
    try { rawLinks = rawLinks.trim() ? JSON.parse(rawLinks) : [] } catch { rawLinks = null }
  }
  if (!Array.isArray(rawLinks)) return { problem: { status: 400, error: 'Evidence links could not be read', field: 'links' } }
  const links = []
  for (const raw of rawLinks) {
    const link = cleanUrl(raw)
    if (link.error) return { problem: { status: 400, error: link.error, field: 'links' } }
    if (link.value && !links.includes(link.value)) links.push(link.value)
  }
  if (links.length > EVIDENCE_LIMITS.links) return { problem: { status: 400, error: `Add at most ${EVIDENCE_LIMITS.links} evidence links`, field: 'links' } }
  return { value: { category, description, originalUrl: original.value, links } }
}

export function reportActionProblem({ report, action, actorId, actorRole, ownerRole }) {
  const rule = reportAction(action)
  if (!rule) return { status: 400, error: 'Unknown report action' }
  if (!report) return { status: 404, error: 'Report not found' }
  if (String(report.reported_by) === String(actorId)) return { status: 403, error: 'You cannot decide on a report you sent' }
  if (report.post_author_id != null && String(report.post_author_id) === String(actorId)) {
    return { status: 403, error: 'You cannot decide on a report about your own content' }
  }
  if (actorRole !== 'admin' && ['moderator', 'admin'].includes(ownerRole)) {
    return { status: 403, error: 'Only the Super Admin can decide on reports about a moderator or admin' }
  }
  if (!rule.from.includes(report.status)) return { status: 409, error: 'This report has already moved on. Reload to see its current status.' }
  return null
}

export function shouldSuspend({ verifiedReporters, role, blockedAt }) {
  return verifiedReporters >= SUSPENSION_THRESHOLD && role !== 'admin' && !blockedAt
}

export function evidenceKind(buffer, { sniffImage, isPdf }) {
  if (isPdf(buffer)) return { mime: 'application/pdf' }
  const image = sniffImage(buffer)
  return image ? { mime: image } : null
}

export const notify = (db, userId, kind, entityType, entityId, text) => db.query(
  `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text) VALUES ($1, NULL, $2, $3, $4, $5)`,
  [userId, kind, entityType, entityId, String(text).slice(0, 500)],
)

export async function verifiedReporterCount(db, userId) {
  const { rows } = await db.query(
    `SELECT count(DISTINCT r.reported_by)::int AS n FROM reports r
     WHERE r.post_author_id = $1 AND r.verified_at IS NOT NULL AND r.status IN ('verified', 'resolved')
       AND r.verified_at > coalesce((SELECT max(restored_at) FROM account_suspensions s WHERE s.user_id = $1), '-infinity'::timestamptz)`,
    [userId],
  )
  return rows[0].n
}

export async function checkSuspension(db, userId, { onSuspend } = {}) {
  const { rows: [user] } = await db.query('SELECT id, name, email, role, blocked_at FROM users WHERE id = $1 FOR UPDATE', [userId])
  if (!user) return { suspended: false, count: 0 }
  const count = await verifiedReporterCount(db, userId)
  if (!shouldSuspend({ verifiedReporters: count, role: user.role, blockedAt: user.blocked_at })) return { suspended: false, count, user }
  const reason = `Automatic suspension: ${count} verified copyright reports from different members`
  await db.query("UPDATE users SET blocked_at = now(), blocked_reason = $2, blocked_by = NULL, blocked_kind = 'copyright' WHERE id = $1", [userId, reason])
  await db.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
  await db.query(
    `INSERT INTO account_suspensions (user_id, kind, reason, verified_reports) VALUES ($1, 'copyright_auto', $2, $3)`,
    [userId, reason, count],
  )
  if (onSuspend) await onSuspend(db, user)
  await notify(db, userId, 'account_suspended', 'user', userId, SUSPENSION_MESSAGE)
  await db.query(
    `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
     SELECT id, NULL, 'moderation_alert', 'user', $1, $2 FROM users WHERE role = 'admin' AND blocked_at IS NULL`,
    [userId, `${user.name}'s account was suspended automatically after ${count} verified copyright reports.`.slice(0, 500)],
  )
  await db.query(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details) VALUES (NULL, 'user.auto_suspended', 'user', $1, $2::jsonb)`,
    [String(userId), JSON.stringify({ verifiedReports: count, role: user.role })],
  )
  return { suspended: true, count, user }
}
