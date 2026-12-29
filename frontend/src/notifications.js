import { createElement } from 'react'
import {
  Bell, ChartBar, ChatCenteredDots, ChatCircle, CheckCircle, Flag, Heart, SealCheck, ShareFat, ShieldCheck, UserCircle, UserPlus, Users, Warning,
} from '@phosphor-icons/react'

export const NOTIFICATION_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'research', label: 'Research' },
  { key: 'safety', label: 'Account and safety' },
]

const ICONS = {
  paper_review: SealCheck, review_request: SealCheck, coauthor: Users, doc_invite: UserPlus, doc_joined: Users,
  like: Heart, paper_like: Heart, reel_like: Heart, reel_comment_like: Heart, comment_like: Heart, story_reaction: Heart,
  comment: ChatCircle, message: ChatCircle, paper_comment: ChatCircle, reel_comment: ChatCircle, reel_comment_reply: ChatCircle, comment_reply: ChatCircle, story_reply: ChatCircle,
  follow: UserPlus, story_mention: UserCircle, reel_tag: UserCircle,
  story_poll_vote: ChartBar, story_question_response: ChatCenteredDots, story_question_answered: ChatCenteredDots, story_quiz_answer: CheckCircle, story_reshare: ShareFat,
  post_removed: Warning, content_warning: Warning, account_suspended: Warning, report_update: ShieldCheck, account_restored: ShieldCheck, moderation_alert: Flag,
}

const TONES = {
  like: 'like', paper_like: 'like', reel_like: 'like', reel_comment_like: 'like', comment_like: 'like', story_reaction: 'like',
  follow: 'follow', doc_invite: 'follow', doc_joined: 'follow', coauthor: 'follow',
  paper_review: 'research', review_request: 'research',
  post_removed: 'alert', content_warning: 'alert', account_suspended: 'alert', moderation_alert: 'alert',
  report_update: 'safe', account_restored: 'safe',
}

export function NotificationGlyph({ kind, ...props }) {
  return createElement(ICONS[kind] ?? Bell, props)
}
export const notificationTone = (kind) => TONES[kind] ?? 'talk'

export function notificationTarget(item, userId) {
  if (item.entity_type === 'conversation') return `/messages?conversation=${item.entity_id}`
  if (item.kind === 'paper_review') return item.entity_id ? `/my-submissions/${item.entity_id}` : '/my-submissions'
  if (item.kind === 'story_mention') return `/?story=${item.entity_id}`
  if (item.kind?.startsWith('story_')) return item.kind === 'story_reshare' || item.kind === 'story_question_answered' ? `/?story=${item.actor_id ?? userId}` : `/?story=${userId}`
  if (['reel_like', 'reel_comment', 'reel_comment_like', 'reel_comment_reply', 'reel_tag'].includes(item.kind)) return `/reels?reel=${item.entity_id}`
  if (item.kind === 'report_update') return '/settings?tab=reports'
  if (['post_removed', 'content_warning', 'account_suspended', 'account_restored', 'moderation_alert'].includes(item.kind)) return null
  if (item.kind === 'comment_like' || item.kind === 'comment_reply') return `/post/${item.entity_id}`
  if (item.kind === 'doc_invite' || item.kind === 'doc_joined') return '/docs'
  if (item.kind === 'review_request') return `/reviews/${item.entity_id}`
  if (item.kind === 'coauthor' && item.entity_type === 'paper') return `/my-submissions/${item.entity_id}`
  if (item.entity_type === 'paper') return `/articles/${item.entity_id}`
  if (item.entity_type === 'user') return `/users/${item.entity_id}`
  if (item.entity_type === 'post') return `/post/${item.entity_id}`
  return null
}

const DAY = 86400000
export function notificationDay(iso, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const time = new Date(iso).getTime()
  if (time >= start) return 'Today'
  if (time >= start - DAY) return 'Yesterday'
  if (time >= start - 6 * DAY) return 'This week'
  return 'Earlier'
}

export function shortAgo(iso, now = Date.now()) {
  const secs = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (secs < 60) return 'now'
  if (secs < 3600) return `${Math.floor(secs / 60)}m`
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`
  if (secs < 7 * 86400) return `${Math.floor(secs / 86400)}d`
  return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short' })
}

export async function markNotificationRead(api, item) {
  if (item.read_at) return item.read_at
  const updated = await api(`/notifications/${item.id}/read`, { method: 'PUT' })
  window.dispatchEvent(new Event('snarp:unread-changed'))
  return updated.read_at
}
