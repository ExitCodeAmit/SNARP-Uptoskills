import express from 'express'

export const NOTIFICATION_GROUPS = {
  likes: ['like', 'paper_like', 'reel_like', 'reel_comment_like', 'comment_like', 'story_reaction'],
  comments: ['comment', 'comment_reply', 'paper_comment', 'reel_comment', 'reel_comment_reply', 'story_reply'],
  follows: ['follow'],
  mentions: ['reel_tag', 'story_mention', 'story_reshare'],
  stories: ['story_poll_vote', 'story_quiz_answer', 'story_question_response', 'story_question_answered'],
  messages: ['message'],
}
export const MESSAGE_AUDIENCES = ['everyone', 'following']

export const mutedKinds = (groups = []) => [...new Set(groups.flatMap((group) => NOTIFICATION_GROUPS[group] ?? []))]

export async function mutedKindsFor(db, userId) {
  const { rows } = await db.query('SELECT muted_notification_groups FROM users WHERE id = $1', [userId])
  return mutedKinds(rows[0]?.muted_notification_groups ?? [])
}

export async function messageBlockedReason(db, senderId, recipientId) {
  const { rows } = await db.query(
    `SELECT u.name, u.allow_messages_from,
       EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_id = $2) AS follows_sender
     FROM users u WHERE u.id = $1`, [recipientId, senderId])
  const recipient = rows[0]
  if (!recipient || recipient.allow_messages_from !== 'following' || recipient.follows_sender) return null
  return `${recipient.name} only accepts messages from people they follow`
}

export function preferencesProblem(body) {
  const update = {}
  if ('muted_notification_groups' in body) {
    const groups = body.muted_notification_groups
    if (!Array.isArray(groups) || groups.some((group) => !Object.hasOwn(NOTIFICATION_GROUPS, group))) {
      return { field: 'muted_notification_groups', error: 'Choose notification types from the list' }
    }
    update.muted_notification_groups = [...new Set(groups)]
  }
  if ('allow_messages_from' in body) {
    if (!MESSAGE_AUDIENCES.includes(body.allow_messages_from)) return { field: 'allow_messages_from', error: 'Choose who can message you' }
    update.allow_messages_from = body.allow_messages_from
  }
  if ('hide_from_leaderboard' in body) {
    if (typeof body.hide_from_leaderboard !== 'boolean') return { field: 'hide_from_leaderboard', error: 'Choose whether to show you on the leaderboard' }
    update.hide_from_leaderboard = body.hide_from_leaderboard
  }
  if ('email_sign_in_alerts' in body) {
    if (typeof body.email_sign_in_alerts !== 'boolean') return { field: 'email_sign_in_alerts', error: 'Choose whether to get sign-in alert emails' }
    update.email_sign_in_alerts = body.email_sign_in_alerts
  }
  if (!Object.keys(update).length) return { field: 'body', error: 'Nothing to update' }
  return { update }
}

const PREFERENCE_COLUMNS = 'muted_notification_groups, allow_messages_from, hide_from_leaderboard, email_sign_in_alerts'
const EMAIL_ISSUE = '(SELECT s.reason FROM email_suppressions s WHERE s.email = lower(users.email)) AS email_issue'

export function createSettingsRouter({ pool, auth, writeLimiter }) {
  const router = express.Router()

  router.get('/preferences', auth, async (req, res) => {
    const { rows } = await pool.query(`SELECT ${PREFERENCE_COLUMNS}, ${EMAIL_ISSUE} FROM users WHERE id = $1`, [req.userId])
    if (!rows[0]) return res.status(401).json({ error: 'Please log in again' })
    res.json(rows[0])
  })

  router.put('/preferences', auth, writeLimiter, async (req, res) => {
    const result = preferencesProblem(req.body ?? {})
    if (result.error) return res.status(400).json({ error: result.error, field: result.field })
    const entries = Object.entries(result.update)
    const { rows } = await pool.query(
      `UPDATE users SET ${entries.map(([column], index) => `${column} = $${index + 2}`).join(', ')} WHERE id = $1 RETURNING ${PREFERENCE_COLUMNS}, ${EMAIL_ISSUE}`,
      [req.userId, ...entries.map(([, value]) => value)])
    res.json(rows[0])
  })

  router.get('/export', auth, async (req, res) => {
    const id = req.userId
    const one = async (sql) => (await pool.query(sql, [id])).rows
    const [account, posts, comments, paperComments, papers, following, followers, communities, saved] = await Promise.all([
      one(`SELECT u.id, u.name, u.email, u.role, u.created_at, u.allow_messages_from, u.hide_from_leaderboard, u.muted_notification_groups,
             up.institution, up.department, up.research_interests, up.bio, up.skills, up.links
           FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id WHERE u.id = $1`),
      one('SELECT id, body, created_at, updated_at FROM posts WHERE user_id = $1 ORDER BY created_at'),
      one('SELECT id, post_id, body, created_at FROM comments WHERE user_id = $1 ORDER BY created_at'),
      one('SELECT id, paper_id, body, created_at FROM paper_comments WHERE user_id = $1 ORDER BY created_at'),
      one(`SELECT id, title, abstract, doi, domain, tags, authors, status, created_at, published_at, publication_date
           FROM papers WHERE user_id = $1 ORDER BY created_at`),
      one('SELECT u.id, u.name, f.created_at FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = $1 ORDER BY f.created_at'),
      one('SELECT u.id, u.name, f.created_at FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = $1 ORDER BY f.created_at'),
      one('SELECT c.id, c.name, cm.role, cm.joined_at FROM community_members cm JOIN communities c ON c.id = cm.community_id WHERE cm.user_id = $1 ORDER BY cm.joined_at'),
      one('SELECT id, post_id, paper_id, created_at FROM saved_items WHERE user_id = $1 ORDER BY created_at'),
    ])
    res.attachment('snarp-data.json')
    res.json({
      exported_at: new Date().toISOString(),
      account: account[0] ?? null,
      posts,
      comments,
      paper_comments: paperComments,
      papers,
      following,
      followers,
      communities,
      saved,
    })
  })

  return router
}
