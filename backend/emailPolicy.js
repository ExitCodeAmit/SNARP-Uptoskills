import { createHmac, timingSafeEqual } from 'node:crypto'
import { normalizeEmail } from './credentials.js'

export const OPTIONAL_CATEGORIES = { sign_in_alerts: 'email_sign_in_alerts' }
export const SOFT_BOUNCE_LIMIT = 3
export const SOFT_BOUNCE_DAYS = 14

const BLOCK_ALL = new Set(['hard_bounce', 'invalid_email', 'blocked', 'soft_bounce'])
const EVENT_MAP = {
  hard_bounce: 'hard_bounce',
  hardbounce: 'hard_bounce',
  invalid_email: 'invalid_email',
  invalid: 'invalid_email',
  blocked: 'blocked',
  soft_bounce: 'soft_bounce',
  softbounce: 'soft_bounce',
  spam: 'spam',
  complaint: 'spam',
  unsubscribed: 'unsubscribed',
  unsubscribe: 'unsubscribed',
}


export function parseProviderEvents(body) {
  const list = Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : [body]
  return list
    .map((item) => ({
      event: EVENT_MAP[String(item?.event ?? '').toLowerCase().replace(/[\s-]/g, '_')] ?? null,
      email: normalizeEmail(item?.email),
      detail: String(item?.reason ?? item?.message ?? '').slice(0, 300),
    }))
    .filter((item) => item.event && /^[^\s@]+@[^\s@]+$/.test(item.email))
}

export function blocksMessage(reason, category) {
  if (!reason) return false
  if (BLOCK_ALL.has(reason)) return true
  return reason === 'spam' && Boolean(category)
}

const sign = (secret, userId, category) => createHmac('sha256', secret).update(`unsubscribe:${userId}:${category}`).digest('base64url')

export function unsubscribeToken(secret, userId, category) {
  return sign(secret, userId, category)
}

export function checkUnsubscribe(secret, { u, c, t } = {}) {
  const userId = Number(u)
  if (!Number.isInteger(userId) || userId <= 0 || !Object.hasOwn(OPTIONAL_CATEGORIES, c) || typeof t !== 'string') return null
  const expected = Buffer.from(sign(secret, userId, c))
  const given = Buffer.from(t)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return { userId, category: c, column: OPTIONAL_CATEGORIES[c] }
}

export function unsubscribeLinks(base, secret, userId, category) {
  const query = new URLSearchParams({ u: String(userId), c: category, t: unsubscribeToken(secret, userId, category) }).toString()
  return { page: `${base}/unsubscribe?${query}`, oneClick: `${base}/api/email/unsubscribe?${query}` }
}

export function secretMatches(expected, given) {
  if (!expected || typeof given !== 'string') return false
  const a = Buffer.from(expected)
  const b = Buffer.from(given)
  return a.length === b.length && timingSafeEqual(a, b)
}
