import { appendFileSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateCitationInput } from './citations.js'
import { loadResearchAnalytics, parseAnalyticsFilters } from './analytics.js'
import { extractReferenceMatches } from './reference-extractor.js'
import { randomBytes, randomUUID } from 'node:crypto'
import express from 'express'
import pg from 'pg'
import bcrypt from 'bcryptjs'
import multer from 'multer'
import { sniffImage } from './image.js'
import {
  groupStories, mp4Duration, parseOverlay, sniffVideo, splitVideo,
  STORY_ACTIVE_LIMIT, STORY_BACKGROUNDS, STORY_IMAGE_MAX_BYTES, STORY_KINDS, STORY_VIDEO_MAX_BYTES, STORY_VIDEO_MAX_SECONDS,
} from './story.js'
import { DEFAULT_MAX_PDF_BYTES, isPdf, validatePaperSubmission } from './paper.js'
import { checkSuspension, EVIDENCE_LIMITS, evidenceKind, notify, REPORT_STATUSES, reportAction, reportActionProblem, SUSPENSION_MESSAGE, SUSPENSION_THRESHOLD, validateReport, WARNING_MESSAGE } from './contentReports.js'
import {
  analyzeContent, analyzeContentWithAI, FLAG_CATEGORIES, FLAG_SEVERITIES, FLAG_STATUSES, FLAG_TARGET_TYPES, FLAG_WARNING_MESSAGE,
  flagAction, flagActionProblem, generateModeratorBrief, persistModerationFlag,
} from './contentModeration.js'
import { chat as aiChat } from './services/ai.js'
import { createStoryRouter, storyAudienceSql } from './stories/routes.js'
import { analysePdf } from './pdf-analysis.js'
import { rankRecommendations } from './recommendations.js'
import { createSessionToken, REMEMBERED_SESSION_SECONDS, TEMPORARY_SESSION_SECONDS, verifySessionToken } from './session.js'
import { FAILED_ALERT_THRESHOLD, isNewSignIn, LOGIN_EVENT_KINDS, networkOf, NEW_SIGNIN_LOOKBACK_DAYS, normalizeIp, TWO_STEP_ALERT_THRESHOLD } from './security.js'
import { clientOf, cookieNameFor, cookieOptions, csrfProblem, readSessionToken } from './sessionCookie.js'
import { createTicket, decryptSecret, encryptSecret, generateBackupCodes, generateSecret, hashBackupCode, isBackupShape, isTotpShape, otpauthUrl, readTicket, ticketUser, verifyTotp } from './twofactor.js'
import { runMigrations } from './migrate.js'
import { validateProfileUpdate } from './profile.js'
import { validateProfileCard, validateUiColors } from './customization.js'
import { buildPaperDiscovery } from './paper-search.js'
import { buildProfile, recommendPapers, relatedTopics, similarPapers, suggestTopics, topInterests } from './recommend.js'
import { validateCommunity, validateCommunityPost } from './community.js'
import { validateMessageBody, validateRecipientId } from './messaging.js'
import { validateEvent } from './event.js'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { describeDevice, emailProblem, nameProblem, normalizeEmail, passwordProblem } from './credentials.js'
import { anonymise, average, CRITERIA, RECOMMENDATIONS, validateResubmission, validateReview } from './peer-review.js'
import { blockProblem, can, moderationProblem, nextStatus, overrideProblem, PAPER_STATUSES, requirePermission, roleChangeProblem } from './rbac.js'
import { deleteFile, fileDetails, imagekitConfig, isFileId, listReelFiles, parseReelOptions, parseReelSettings, REEL_FOLDER, reelCaptionProblem, reelFileProblem, reelUserFolder, uploadAuth } from './reel.js'
import { assistantConfig, loadGuide, selectGuide, splitGuide, streamAnswer, systemPrompt, validateChat } from './assistant.js'
import { attachCollaborationWebSocket, backfillDocumentSummaries, createCollaborationServer, flushCollaboration } from './collaboration.js'
import { createDocumentsRouter } from './documents.js'
import { createSettingsRouter, messageBlockedReason, mutedKindsFor } from './settings.js'
import { extractPdfText as extractProfilePdfText } from './pdfExtractor.js'
import { generateWithGemini } from './gemini.js'
import { buildSessionAnswerMessages, buildStandaloneQueryMessages, normalizeChatTitle, parseChatQuestion } from './chatSession.js'
import { buildPaperAnswerMessages, canAccessPaperForChat } from './paperChat.js'
import { chatProvider, completeChat, indexPaper, indexPendingPapers, searchExcerpts } from './paper-chat.js'
import { createMailer, createVerificationToken, failedSignInEmail, hashToken, newSignInEmail, isTokenShape, passwordResetEmail, postRemovedEmail, accountSuspendedEmail, RESET_TTL_MINUTES, settleWithin, twoStepOffEmail, VERIFICATION_TTL_HOURS, verificationEmail } from './mailer.js'
import { OPTIONAL_CATEGORIES, SOFT_BOUNCE_DAYS, SOFT_BOUNCE_LIMIT, blocksMessage, checkUnsubscribe, parseProviderEvents, secretMatches, unsubscribeLinks } from './emailPolicy.js'
import { buildRobots, buildSitemap, excerpt, headTags, injectTags, metaRoute } from './seo.js'
import { fileHash, contentHash, extractPdfText, normalizeDoi, checkDuplicate, saveFingerprint, signatureSimilarity } from './dedup.js'

const FRONTEND_DIST = process.env.FRONTEND_DIST || fileURLToPath(new URL('../frontend/dist/', import.meta.url))
const SERVE_FRONTEND = process.env.SERVE_FRONTEND !== 'false' && existsSync(join(FRONTEND_DIST, 'index.html'))

const IS_PRODUCTION = process.env.NODE_ENV === 'production'
const DATABASE_URL = process.env.DATABASE_URL?.trim() || ''
const DB_NAME = process.env.PGDATABASE || 'snarp'
const dbConfig = { ...(DATABASE_URL ? { connectionString: DATABASE_URL } : { database: DB_NAME }), connectionTimeoutMillis: 10000 }
const DB_AUTO_CREATE = process.env.DB_AUTO_CREATE
  ? process.env.DB_AUTO_CREATE === 'true'
  : !IS_PRODUCTION && !DATABASE_URL
const PORT = process.env.PORT || 5000
const PG_POOL_MAX = Number.parseInt(process.env.PGPOOL_MAX || '10', 10)
if (!Number.isSafeInteger(PG_POOL_MAX) || PG_POOL_MAX < 1 || PG_POOL_MAX > 100) {
  throw new Error('PGPOOL_MAX must be an integer between 1 and 100')
}
const log = (level, event, fields = {}) => console.log(JSON.stringify({
  timestamp: new Date().toISOString(), level, event, ...fields,
}))
const REQUIRE_EMAIL_VERIFICATION = process.env.REQUIRE_EMAIL_VERIFICATION !== 'false'
const APP_URL = (process.env.APP_URL || '').trim().replace(/\/$/, '')
const TRUSTED_HOSTS = (() => { try { return APP_URL ? [new URL(APP_URL).host] : [] } catch { return [] } })()
const BREVO_WEBHOOK_SECRET = (process.env.BREVO_WEBHOOK_SECRET || '').trim()
const mailer = createMailer({ log, guard: (message) => mailGuard(message) })

async function mailGuard({ to, category }) {
  const email = normalizeEmail(to)
  const column = category ? OPTIONAL_CATEGORIES[category] : null
  try {
    const { rows } = await pool.query(
      `SELECT (SELECT reason FROM email_suppressions WHERE email = $1) AS reason,
        ${column ? `(SELECT ${column} FROM users WHERE lower(email) = $1 LIMIT 1)` : 'true'} AS wanted`,
      [email],
    )
    const { reason, wanted } = rows[0] ?? {}
    if (blocksMessage(reason, category)) return `suppressed_${reason}`
    if (wanted === false) return 'unsubscribed'
    return null
  } catch (err) {
    log('error', 'mail_guard_failed', { message: err.message })
    return null
  }
}

function optionalMail(userId, category, req) {
  const links = unsubscribeLinks(appBase(req), JWT_SECRET, userId, category)
  return {
    category,
    unsubscribe: links.page,
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}

const clearSuppression = (email, db = pool) => db.query("DELETE FROM email_suppressions WHERE email = $1 AND reason <> 'spam'", [normalizeEmail(email)])
const configuredMaxPdfBytes = Number(process.env.PAPER_MAX_PDF_BYTES || '')
const MAX_PDF_BYTES = Number.isSafeInteger(configuredMaxPdfBytes) && configuredMaxPdfBytes > 0
  ? Math.min(configuredMaxPdfBytes, DEFAULT_MAX_PDF_BYTES)
  : DEFAULT_MAX_PDF_BYTES

if (!process.env.JWT_SECRET && IS_PRODUCTION) {
  throw new Error('JWT_SECRET must be configured in production')
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = randomBytes(48).toString('hex')
  appendFileSync(new URL('.env', import.meta.url), `\nJWT_SECRET=${process.env.JWT_SECRET}\n`)
  log('info', 'development_secret_generated')
}
if (Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32) {
  throw new Error('JWT_SECRET must be at least 32 bytes')
}
const JWT_SECRET = process.env.JWT_SECRET
const TOTP_KEY = process.env.TOTP_ENCRYPTION_KEY || JWT_SECRET
const BLOCKED_MESSAGE = 'This account has been suspended. Contact the platform administrator if you think this is a mistake.'
const blockedMessage = (user) => (user?.blocked_kind === 'copyright' ? SUSPENSION_MESSAGE : BLOCKED_MESSAGE)
const DUMMY_PASSWORD_HASH = await bcrypt.hash(randomBytes(32).toString('hex'), 10)
const isPgId = (value) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647
const isSafeId = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
const isPgBigId = (value) => {
  if (!/^\d+$/.test(value)) return false
  try { return BigInt(value) > 0n && BigInt(value) <= 9223372036854775807n } catch { return false }
}

async function createDatabaseIfMissing() {
  const admin = new pg.Client({ database: 'postgres' })
  let adminConnected = false
  try {
    await admin.connect()
    adminConnected = true
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME])
    if (!rowCount) {
      try {
        await admin.query(`CREATE DATABASE "${DB_NAME.replaceAll('"', '""')}"`)
        log('info', 'database_created', { database: DB_NAME })
      } catch (err) {
        if (err.code !== '42P04') throw err
      }
    }
  } finally {
    if (adminConnected) await admin.end()
  }
}

async function setupDb() {
  if (DB_AUTO_CREATE) await createDatabaseIfMissing()
  const pool = new pg.Pool({ ...dbConfig, max: PG_POOL_MAX, idleTimeoutMillis: 300000, keepAlive: true, keepAliveInitialDelayMillis: 10000 })
  pool.on('error', (err) => log('error', 'database_pool_error', { code: err.code ?? 'unknown' }))
  try {
    await runMigrations(pool, new URL('./migrations/', import.meta.url))
  } catch (err) {
    await pool.end()
    throw err
  }
  return pool
}

const RETRYABLE_DB_ERRORS = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', '57P03'])
async function setupDbWithRetry(attempts = 5) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await setupDb()
    } catch (err) {
      const retryable = RETRYABLE_DB_ERRORS.has(err.code) || /timeout|terminated unexpectedly/i.test(err.message ?? '')
      if (!retryable || attempt >= attempts) throw err
      const waitMs = 2000 * 2 ** (attempt - 1)
      log('warn', 'database_setup_retry', { attempt, waitMs, code: err.code ?? 'unknown', message: err.message })
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
  }
}

const pool = await setupDbWithRetry().catch((err) => {
  log('error', 'database_setup_failed', { code: err.code ?? 'unknown', message: err.message })
  console.error('Check DATABASE_URL or PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE')
  process.exit(1)
})

backfillDocumentSummaries(pool).catch((err) => log('error', 'document_summary_backfill_failed', { message: err.message }))

const app = express()
// Render (which sets RENDER=true) puts exactly one proxy in front of the app, so its address is
// replaced by the client's from X-Forwarded-For. An explicit TRUST_PROXY always takes precedence.
const ON_RENDER = process.env.RENDER === 'true'
const trustProxyConfig = process.env.TRUST_PROXY?.trim() || (ON_RENDER ? '1' : '')
if (trustProxyConfig) {
  if (/^(true|false)$/i.test(trustProxyConfig)) {
    throw new Error('TRUST_PROXY must be a hop count or a comma-separated list of trusted proxy IPs/CIDRs, not true/false')
  }
  const hopCount = Number(trustProxyConfig)
  app.set('trust proxy', Number.isSafeInteger(hopCount) && hopCount >= 0
    ? hopCount
    : trustProxyConfig.split(',').map((proxy) => proxy.trim()).filter(Boolean))
} else if (!IS_PRODUCTION) {
  app.set('trust proxy', 'loopback')
}
app.disable('x-powered-by')
const IMAGEKIT = imagekitConfig()
const REEL_ORIGIN = IMAGEKIT ? ` ${IMAGEKIT.origin}` : ''
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${REEL_ORIGIN}`,
  "font-src 'self' data:",
  `connect-src 'self' blob:${IMAGEKIT ? ' https://upload.imagekit.io' : ''}`,
  `media-src 'self' blob:${REEL_ORIGIN}`,
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'Cross-Origin-Opener-Policy': 'same-origin',
  })
  if (IS_PRODUCTION && req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  next()
})
app.use(express.json({ limit: '100kb' }))
app.use('/api', (req, res, next) => {
  const problem = csrfProblem(req, { trustedHosts: TRUSTED_HOSTS })
  if (problem) return res.status(403).json({ error: problem, code: 'csrf' })
  next()
})

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many signup attempts. Please try again later.',
    })
  },
})

const accountLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `login:${normalizeEmail(req.body?.email)}`,
  handler: (req, res) => {
    recordLogin(null, 'rate_limited', req)
    res.status(429).json({ error: 'Too many failed attempts for this account. Wait 15 minutes, then try again.' })
  },
})

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    recordLogin(null, 'rate_limited', req)
    res.status(429).json({
      error: 'Too many failed login attempts. Please try again later.',
    })
  },
})

const resendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `resend:${normalizeEmail(req.body?.email)}`,
  handler: (_req, res) => res.status(429).json({ error: 'Too many emails requested. Wait 15 minutes, then try again.' }),
})

const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'Too many attempts. Please try again later.' }),
})

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number.parseInt(process.env.API_RATE_LIMIT, 10) || 1500,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health',
  handler: (_req, res) => res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' }),
})
app.use('/api', apiLimiter)

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number.parseInt(process.env.WRITE_RATE_LIMIT, 10) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.userId}`,
  handler: (_req, res) => res.status(429).json({ error: 'You are doing that too often. Please wait a minute and try again.' }),
})

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.userId}`,
  handler: (_req, res) => res.status(429).json({ error: 'Too many password attempts. Please try again later.' }),
})

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 20, fieldSize: 64 * 1024 } })
const paperUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PDF_BYTES, files: 1 } })

const publicUser = ({
  id, name, email, role, created_at, profile_image_id,
  institution = '', department = '', research_interests = [], bio = '', skills = [], links = [],
}) => ({
  id,
  name,
  email,
  role,
  created_at,
  avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null,
  institution,
  department,
  research_interests,
  bio,
  skills,
  links,
})
const deviceOf = (req) => describeDevice(req?.get('user-agent')).slice(0, 80)
// In local development the API and Vite frontend run on separate ports. Links in emails
// must open the frontend so its client-side routes can handle verification and password resets.
const appBase = (req) => APP_URL || (!IS_PRODUCTION && !SERVE_FRONTEND
  ? 'http://localhost:5173'
  : IS_PRODUCTION ? `http://localhost:${PORT}` : `${req.protocol}://${req.get('host')}`)

const recordLogin = (userId, kind, req) => pool.query(
  'INSERT INTO login_events (user_id, kind, ip, device) VALUES ($1, $2, $3, $4)',
  [userId ?? null, kind, normalizeIp(req.ip).slice(0, 64), deviceOf(req)],
).catch((err) => log('error', 'login_event_failed', { message: err.message }))

async function watchSignIn(user, req, desk) {
  const current = { device: deviceOf(req), network: networkOf(req.ip) }
  const { rows } = await pool.query(
    `SELECT DISTINCT device, ip FROM login_events
     WHERE user_id = $1 AND kind IN ('login', 'desk_login') AND created_at > now() - make_interval(days => $2)
     ORDER BY device, ip LIMIT 300`,
    [user.id, NEW_SIGNIN_LOOKBACK_DAYS],
  )
  await recordLogin(user.id, desk ? 'desk_login' : 'login', req)
  if (!isNewSignIn(current, rows.map((row) => ({ device: row.device, network: networkOf(row.ip) })))) return
  await recordLogin(user.id, 'new_sign_in', req)
  const when = new Date().toUTCString()
  const optional = desk ? {} : optionalMail(user.id, 'sign_in_alerts', req)
  const { delivered } = await mailer.send({
    to: user.email,
    category: optional.category,
    headers: optional.headers,
    ...newSignInEmail({ name: user.name, device: current.device, ip: normalizeIp(req.ip) || 'Unknown', when, link: `${appBase(req)}/settings?tab=security`, desk, unsubscribe: optional.unsubscribe }),
  })
  if (delivered) log('info', 'new_sign_in_alert_sent', { userId: user.id })
}

async function failedAttempt(user, kind, req) {
  await recordLogin(user?.id, kind, req)
  if (!user) return
  const twoStep = kind === 'two_step_failed'
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM login_events
     WHERE user_id = $1 AND kind = ANY($2::text[]) AND created_at > now() - interval '15 minutes'`,
    [user.id, twoStep ? ['two_step_failed'] : ['login_failed', 'desk_failed']],
  )
  if (rows[0].n < (twoStep ? TWO_STEP_ALERT_THRESHOLD : FAILED_ALERT_THRESHOLD)) return
  const claimed = await pool.query(
    `UPDATE users SET failed_login_alert_at = now()
     WHERE id = $1 AND (failed_login_alert_at IS NULL OR failed_login_alert_at < now() - interval '1 hour') RETURNING id`,
    [user.id],
  )
  if (!claimed.rowCount) return
  const optional = optionalMail(user.id, 'sign_in_alerts', req)
  await mailer.send({
    to: user.email,
    category: optional.category,
    headers: optional.headers,
    ...failedSignInEmail({ name: user.name, count: rows[0].n, link: `${appBase(req)}/settings?tab=security`, twoStep, unsubscribe: optional.unsubscribe }),
  })
  log('info', 'failed_sign_in_alert_sent', { userId: user.id, kind })
}

const watchInBackground = (promise, event) => promise.catch((err) => log('error', event, { message: err.message }))

async function issue(user, remember = true, req = null, { mfa = false } = {}) {
  if (user.blocked_at) throw Object.assign(new Error(blockedMessage(user)), { status: 403 })
  if (req) watchInBackground(watchSignIn(user, req, mfa), 'sign_in_watch_failed')
  const sessionId = randomUUID()
  const expiresIn = remember ? REMEMBERED_SESSION_SECONDS : TEMPORARY_SESSION_SECONDS
  const expiresAt = new Date(Date.now() + expiresIn * 1000)
  await pool.query('DELETE FROM auth_sessions WHERE expires_at <= now() OR revoked_at < now() - interval \'30 days\'')
  await pool.query(
    'INSERT INTO auth_sessions (id, user_id, expires_at, user_agent, remember, mfa_at, network) VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END, $7)',
    [sessionId, user.id, expiresAt, String(req?.get('user-agent') ?? '').slice(0, 400), remember, mfa, req ? networkOf(req.ip) : '']
  )
  await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
  const { token } = createSessionToken(user.id, sessionId, JWT_SECRET, remember)
  return { token, user: publicUser(user), persistMs: remember ? expiresIn * 1000 : null }
}

const cookieSecure = (req) => IS_PRODUCTION || req.secure

function sendSession(req, res, session, extra = {}, status = 200) {
  const { token, user, persistMs } = session
  res.cookie(cookieNameFor(req), token, cookieOptions({ secure: cookieSecure(req), maxAgeMs: persistMs }))
  res.status(status).json({ ...(clientOf(req) ? {} : { token }), user, ...extra })
}

const clearSessionCookie = (req, res) => res.clearCookie(cookieNameFor(req), cookieOptions({ secure: cookieSecure(req) }))

async function auth(req, res, next) {
  const { token } = readSessionToken(req)
  let payload
  try {
    payload = verifySessionToken(token, JWT_SECRET)
  } catch {
    return res.status(401).json({ error: 'Please log in again' })
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.role, u.blocked_at, u.blocked_kind, s.revoked_at IS NULL AND s.expires_at > now() AS valid,
         s.last_seen_at < now() - interval '5 minutes' AS stale, s.mfa_at IS NOT NULL AS mfa
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2`,
      [payload.jti, payload.sub]
    )
    if (rows[0]?.blocked_at) {
      if (rows[0].valid) await pool.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [payload.sub])
      return res.status(403).json({ error: blockedMessage(rows[0]), code: 'account_blocked' })
    }
    if (!rows[0]?.valid) return res.status(401).json({ error: 'Please log in again' })
    if (rows[0].stale) {
      pool.query('UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1', [payload.jti])
        .catch((err) => log('error', 'session_touch_failed', { message: err.message }))
    }
    req.userId = payload.sub
    req.sessionId = payload.jti
    req.userRole = rows[0].role
    req.sessionMfa = rows[0].mfa === true
    return next()
  } catch (err) {
    return next(err)
  }
}

async function optionalAuth(req, res, next) {
  const { token, viaCookie, malformed } = readSessionToken(req)
  if (!token && !malformed) return next()
  const guest = () => (viaCookie ? next() : res.status(401).json({ error: 'Please log in again' }))
  if (malformed) return guest()

  let payload
  try {
    payload = verifySessionToken(token, JWT_SECRET)
  } catch {
    return guest()
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.role, u.blocked_at, u.blocked_kind,
         s.revoked_at IS NULL AND s.expires_at > now() AS valid,
         s.last_seen_at < now() - interval '5 minutes' AS stale
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2`,
      [payload.jti, payload.sub]
    )

    if (rows[0]?.blocked_at) {
      if (rows[0].valid) {
        await pool.query(
          'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
          [payload.sub]
        )
      }
      return res.status(403).json({
        error: blockedMessage(rows[0]),
        code: 'account_blocked'
      })
    }

    if (!rows[0]?.valid) {
      return guest()
    }

    if (rows[0].stale) {
      pool.query(
        'UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1',
        [payload.jti]
      ).catch((err) =>
        log('error', 'session_touch_failed', { message: err.message })
      )
    }

    req.userId = payload.sub
    req.sessionId = payload.jti
    req.userRole = rows[0].role

    return next()
  } catch (err) {
    return next(err)
  }
}

const requireAuthor = requirePermission('papers.submit', 'Author access required')
const isModerator = (req) => can(req.userRole, 'papers.moderate')
const isSuperAdmin = (req) => can(req.userRole, 'admin.access')
const isReviewer = (req) => ['author', 'moderator', 'admin'].includes(req.userRole)
const requireModerator = requirePermission('papers.moderate', 'Moderator or Super Admin access required')
const requireTwoStep = (req, res, next) => {
  if (!req.sessionMfa) return res.status(403).json({ error: 'Sign in to the admin desk to continue', code: 'mfa_required' })
  next()
}
const deskOnly = (permission) => {
  const allowed = requirePermission(permission, 'Super Admin access required')
  return (req, res, next) => allowed(req, res, () => requireTwoStep(req, res, next))
}
const requireAdmin = deskOnly('admin.access')

function requireEventOrganizer(req, res, next) {
  if (!['author', 'moderator', 'admin'].includes(req.userRole)) {
    return res.status(403).json({ error: 'Author, Moderator, or Admin access required to manage events' })
  }
  next()
}

app.post('/api/auth/signup', signupLimiter, async (req, res) => {
  const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ')
  const email = normalizeEmail(req.body?.email)
  const password = String(req.body?.password ?? '')
  const role = req.body?.role === 'author' ? 'author' : 'user'
  const problem = [['name', nameProblem(name)], ['email', emailProblem(email)], ['password', passwordProblem(password, { email, name })]]
    .find(([, message]) => message)
  if (problem) return res.status(400).json({ error: problem[1], field: problem[0] })

  const hash = await bcrypt.hash(password, 10)
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, email_verified_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN NULL ELSE now() END) RETURNING *`,
      [name, email, hash, role, REQUIRE_EMAIL_VERIFICATION]
    )
    if (!REQUIRE_EMAIL_VERIFICATION) return sendSession(req, res, await issue(rows[0], true, req), {}, 201)
    // Wait a short time for the email; if it is still sending, the account is created anyway and
    // delivery carries on in the background (email_sent is null). The user can always resend.
    const emailSent = await settleWithin(sendVerification(rows[0], req), SIGNUP_MAIL_WAIT_MS)
    res.status(201).json({ verification_required: true, email, email_sent: emailSent })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An account with this email already exists. Log in instead?', field: 'email' })
    throw err
  }
})

app.post('/api/auth/login', loginLimiter, accountLoginLimiter, async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = String(req.body?.password ?? '')
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email])
  const passwordMatches = await bcrypt.compare(password, rows[0]?.password_hash ?? DUMMY_PASSWORD_HASH)
  if (!rows[0] || !passwordMatches) {
    watchInBackground(failedAttempt(rows[0], 'login_failed', req), 'failed_attempt_watch_failed')
    return res.status(401).json({ error: 'Incorrect email or password' })
  }
  if (!rows[0].email_verified_at) {
    return res.status(403).json({
      error: 'Confirm your email address first. We sent a link to your inbox when you signed up.',
      code: 'email_unverified',
    })
  }
  if (rows[0].blocked_at) return res.status(403).json({ error: blockedMessage(rows[0]), code: 'account_blocked' })
  const remember = req.body?.remember !== false
  sendSession(req, res, await issue(rows[0], remember, req))
})

app.post('/api/admin/login', loginLimiter, accountLoginLimiter, async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = String(req.body?.password ?? '')
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email])
  const passwordMatches = await bcrypt.compare(password, rows[0]?.password_hash ?? DUMMY_PASSWORD_HASH)
  const user = rows[0]
  if (!user || !passwordMatches || !can(user.role, 'admin.access') || !user.email_verified_at) {
    watchInBackground(failedAttempt(user, 'desk_failed', req), 'failed_attempt_watch_failed')
    return res.status(401).json({ error: 'These details do not open the admin desk' })
  }
  if (user.blocked_at) return res.status(403).json({ error: blockedMessage(user), code: 'account_blocked' })
  if (user.totp_enabled_at && user.totp_secret) {
    return res.json({ twoFactor: 'verify', ticket: createTicket(user.id, 'verify', JWT_SECRET) })
  }
  const session = await issue(user, false, req, { mfa: true })
  await audit(pool, user.id, 'admin.login', 'user', user.id, { method: 'password' })
  sendSession(req, res, session, { twoFactor: 'off' })
})

const twoStepLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `2fa:${ticketUser(req.body?.ticket) ?? (req.userId ? `user:${req.userId}` : ipKeyGenerator(req.ip))}`,
  handler: (_req, res) => res.status(429).json({ error: 'Too many wrong codes. Wait 15 minutes, then sign in again.' }),
})

async function useTotp(user, code) {
  let secret
  try { secret = decryptSecret(user.totp_secret, TOTP_KEY) } catch { return false }
  const step = verifyTotp(secret, code, { lastStep: user.totp_last_step })
  if (step == null) return false
  const { rowCount } = await pool.query(
    'UPDATE users SET totp_last_step = $1 WHERE id = $2 AND (totp_last_step IS NULL OR totp_last_step < $1)',
    [step, user.id],
  )
  return rowCount === 1
}

async function newBackupCodes(db, userId) {
  const codes = generateBackupCodes()
  await db.query('DELETE FROM admin_backup_codes WHERE user_id = $1', [userId])
  await db.query(
    'INSERT INTO admin_backup_codes (user_id, code_hash) SELECT $1, unnest($2::text[])',
    [userId, codes.map(hashBackupCode)],
  )
  return codes
}

const backupCodesLeft = async (userId) => (await pool.query(
  'SELECT count(*)::int AS n FROM admin_backup_codes WHERE user_id = $1 AND used_at IS NULL', [userId],
)).rows[0].n

app.post('/api/admin/login/verify', loginLimiter, twoStepLimiter, async (req, res) => {
  const ticket = readTicket(req.body?.ticket, JWT_SECRET)
  if (!ticket) return res.status(401).json({ error: 'This sign-in expired. Enter your email and password again.', code: 'ticket_expired' })
  const code = String(req.body?.code ?? '')
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [ticket.userId])
  const user = rows[0]
  if (!user || !can(user.role, 'admin.access') || !user.totp_secret || !user.totp_enabled_at || ticket.mode !== 'verify') {
    return res.status(401).json({ error: 'This sign-in expired. Enter your email and password again.', code: 'ticket_expired' })
  }
  if (user.blocked_at) return res.status(403).json({ error: blockedMessage(user), code: 'account_blocked' })

  let method = null
  if (isTotpShape(code) && await useTotp(user, code)) method = 'totp'
  else if (isBackupShape(code)) {
    const used = await pool.query(
      'UPDATE admin_backup_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING id',
      [user.id, hashBackupCode(code)],
    )
    if (used.rowCount === 1) method = 'backup_code'
  }
  if (!method) watchInBackground(failedAttempt(user, 'two_step_failed', req), 'failed_attempt_watch_failed')
  if (!method) return res.status(400).json({ error: 'That code did not work. Use the newest code from your app or an unused backup code.', field: 'code' })
  const session = await issue(user, false, req, { mfa: true })
  await audit(pool, user.id, 'admin.login', 'user', user.id, { method })
  sendSession(req, res, session, method === 'backup_code' ? { backupCodesLeft: await backupCodesLeft(user.id) } : {})
})

app.get('/api/admin/security', auth, requireAdmin, async (req, res) => {
  const kind = LOGIN_EVENT_KINDS.includes(req.query.kind) ? req.query.kind : ''
  const FAILED = "('login_failed', 'desk_failed', 'two_step_failed')"
  const [summary, ips, accounts, recent] = await Promise.all([
    pool.query(`SELECT
        count(*) FILTER (WHERE kind IN ('login', 'desk_login'))::int AS logins,
        count(*) FILTER (WHERE kind IN ('login_failed', 'desk_failed'))::int AS failed,
        count(*) FILTER (WHERE kind = 'two_step_failed')::int AS two_step_failed,
        count(*) FILTER (WHERE kind = 'new_sign_in')::int AS new_sign_ins,
        count(*) FILTER (WHERE kind = 'rate_limited')::int AS rate_limited,
        count(DISTINCT ip) FILTER (WHERE kind IN ${FAILED})::int AS failing_ips
      FROM login_events WHERE created_at > now() - interval '24 hours'`),
    pool.query(`SELECT ip, count(*)::int AS failures, count(DISTINCT user_id)::int AS accounts, max(created_at) AS last_at
      FROM login_events WHERE (kind IN ${FAILED} OR kind = 'rate_limited') AND created_at > now() - interval '24 hours'
      GROUP BY ip ORDER BY failures DESC, last_at DESC LIMIT 10`),
    pool.query(`SELECT e.user_id, u.name, u.email, u.role, count(*)::int AS failures, max(e.created_at) AS last_at
      FROM login_events e JOIN users u ON u.id = e.user_id
      WHERE e.kind IN ${FAILED} AND e.created_at > now() - interval '24 hours'
      GROUP BY e.user_id, u.name, u.email, u.role ORDER BY failures DESC, last_at DESC LIMIT 10`),
    pool.query(`SELECT e.id, e.kind, e.ip, e.device, e.created_at, e.user_id, u.name, u.role
      FROM login_events e LEFT JOIN users u ON u.id = e.user_id
      WHERE ($1 = '' OR e.kind = $1) ORDER BY e.created_at DESC, e.id DESC LIMIT 50`, [kind]),
  ])
  res.json({ summary: summary.rows[0], ips: ips.rows, accounts: accounts.rows, recent: recent.rows })
})

app.get('/api/admin/2fa', auth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query('SELECT totp_enabled_at FROM users WHERE id = $1', [req.userId])
  res.json({ enabled_at: rows[0]?.totp_enabled_at ?? null, backup_codes_left: await backupCodesLeft(req.userId) })
})

app.post('/api/admin/2fa/setup', auth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query('SELECT email, totp_enabled_at FROM users WHERE id = $1', [req.userId])
  if (rows[0].totp_enabled_at) return res.status(409).json({ error: 'Two-step sign-in is already on' })
  const secret = generateSecret()
  await pool.query('UPDATE users SET totp_secret = $1, totp_last_step = NULL WHERE id = $2', [encryptSecret(secret, TOTP_KEY), req.userId])
  res.json({ secret, otpauthUrl: otpauthUrl(secret, rows[0].email) })
})

app.post('/api/admin/2fa/enable', auth, requireAdmin, twoStepLimiter, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId])
  const user = rows[0]
  if (user.totp_enabled_at) return res.status(409).json({ error: 'Two-step sign-in is already on' })
  if (!user.totp_secret) return res.status(400).json({ error: 'Start the setup again to get a new QR code', code: 'setup_expired' })
  if (!isTotpShape(req.body?.code) || !(await useTotp(user, req.body.code))) {
    return res.status(400).json({ error: 'That code did not match. Check the time on your phone and try the newest code.', field: 'code' })
  }
  const client = await pool.connect()
  let backupCodes
  try {
    await client.query('BEGIN')
    await client.query('UPDATE users SET totp_enabled_at = now() WHERE id = $1', [user.id])
    backupCodes = await newBackupCodes(client, user.id)
    await client.query(
      'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND mfa_at IS NOT NULL AND revoked_at IS NULL',
      [user.id, req.sessionId],
    )
    await audit(client, user.id, 'admin.2fa_enabled', 'user', user.id, {})
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
  res.json({ backupCodes })
})

app.post('/api/admin/2fa/disable', auth, requireAdmin, twoStepLimiter, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId])
  const user = rows[0]
  if (!user.totp_enabled_at) return res.status(409).json({ error: 'Two-step sign-in is already off' })
  if (!(await bcrypt.compare(String(req.body?.password ?? ''), user.password_hash))) {
    return res.status(400).json({ error: 'That password is not right', field: 'password' })
  }
  const code = String(req.body?.code ?? '')
  let ok = isTotpShape(code) && await useTotp(user, code)
  if (!ok && isBackupShape(code)) {
    ok = (await pool.query('SELECT 1 FROM admin_backup_codes WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL', [user.id, hashBackupCode(code)])).rowCount === 1
  }
  if (!ok) {
    watchInBackground(failedAttempt(user, 'two_step_failed', req), 'failed_attempt_watch_failed')
    return res.status(400).json({ error: 'That code did not work. Use the newest code from your app or an unused backup code.', field: 'code' })
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = $1', [user.id])
    await client.query('DELETE FROM admin_backup_codes WHERE user_id = $1', [user.id])
    await audit(client, user.id, 'admin.2fa_disabled', 'user', user.id, {})
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
  const when = new Date().toUTCString()
  watchInBackground(mailer.send({ to: user.email, ...twoStepOffEmail({ name: user.name, when, link: `${appBase(req)}/admin` }) }), 'two_step_off_mail_failed')
  res.json({ ok: true })
})

app.post('/api/admin/2fa/backup-codes', auth, requireAdmin, twoStepLimiter, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId])
  if (!rows[0].totp_enabled_at) return res.status(409).json({ error: 'Turn on two-step sign-in first' })
  if (!isTotpShape(req.body?.code) || !(await useTotp(rows[0], req.body.code))) {
    return res.status(400).json({ error: 'Enter the current 6-digit code from your authenticator app', field: 'code' })
  }
  const backupCodes = await newBackupCodes(pool, req.userId)
  await audit(pool, req.userId, 'admin.2fa_backup_codes', 'user', req.userId, {})
  res.json({ backupCodes })
})

const SIGNUP_MAIL_WAIT_MS = 8_000

// Stores a new verification link for the user and emails it. Resolves to true when the email was
// delivered and false when it could not be; never rejects (failures are logged).
async function sendVerification(user, req) {
  const { token, hash } = createVerificationToken()
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1 AND used_at IS NULL', [user.id])
  await pool.query(
    `INSERT INTO email_verifications (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(hours => $3))`,
    [hash, user.id, VERIFICATION_TTL_HOURS]
  )
  const base = appBase(req)
  const link = `${base}/verify-email?token=${token}`
  try {
    const { delivered } = await mailer.send({ to: user.email, ...verificationEmail({ name: user.name, link }) })
    if (delivered) log('info', 'verification_email_sent', { userId: user.id, provider: mailer.provider })
    return delivered
  } catch (err) {
    log('error', 'verification_email_failed', { userId: user.id, provider: mailer.provider, code: err.code ?? null, status: err.status ?? null, message: err.message })
    return false
  }
}

// Runs a delivery without making the request wait for it.
const inBackground = (promise, event, fields) => promise.catch((err) => log('error', event, { ...fields, message: err.message }))

app.post('/api/auth/verify-email', verifyLimiter, async (req, res) => {
  const token = req.body?.token
  if (!isTokenShape(token)) return res.status(400).json({ error: 'This verification link is not valid.', code: 'invalid' })
  const hash = hashToken(token)
  const { rows } = await pool.query(
    `UPDATE email_verifications SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
    [hash]
  )
  if (!rows[0]) {
    const { rows: known } = await pool.query(
      `SELECT v.used_at, v.expires_at <= now() AS expired, u.email_verified_at, u.email
       FROM email_verifications v JOIN users u ON u.id = v.user_id WHERE v.token_hash = $1`,
      [hash]
    )
    if (known[0]?.used_at || known[0]?.email_verified_at) {
      return res.status(410).json({ error: 'This link has already been used. Your email is confirmed, so you can log in.', code: 'already_verified' })
    }
    if (known[0]?.expired) {
      return res.status(410).json({ error: 'This verification link has expired. Request a new one below.', code: 'expired', email: known[0].email })
    }
    return res.status(400).json({ error: 'This verification link is not valid. Request a new one below.', code: 'invalid' })
  }
  const { rows: users } = await pool.query(
    'UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 RETURNING *',
    [rows[0].user_id]
  )
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1 AND used_at IS NULL', [rows[0].user_id])
  await clearSuppression(users[0].email)
  sendSession(req, res, await issue(users[0], true, req))
})

app.post('/api/auth/forgot-password', verifyLimiter, resendLimiter, async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (emailProblem(email)) return res.status(400).json({ error: 'Enter a valid email address', field: 'email' })
  const { rows } = await pool.query(
    `SELECT u.* FROM users u WHERE u.email = $1
     AND NOT EXISTS (SELECT 1 FROM password_resets r WHERE r.user_id = u.id AND r.created_at > now() - interval '60 seconds')`,
    [email]
  )
  const user = rows[0]
  if (user) {
    const { token, hash } = createVerificationToken()
    await pool.query('DELETE FROM password_resets WHERE user_id = $1 AND used_at IS NULL', [user.id])
    await pool.query(
      'INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))',
      [hash, user.id, RESET_TTL_MINUTES]
    )
    const base = appBase(req)
    // Sent in the background: the reply is the same, and as fast, whether or not the account exists.
    inBackground(
      mailer.send({ to: user.email, ...passwordResetEmail({ name: user.name, link: `${base}/reset-password?token=${token}` }) }),
      'password_reset_email_failed',
      { userId: user.id, provider: mailer.provider },
    )
  }
  res.json({ message: 'If an account uses that email, a link to reset the password is on its way. It works for 60 minutes.' })
})

app.post('/api/auth/reset-password', verifyLimiter, async (req, res) => {
  const token = req.body?.token
  const password = String(req.body?.password ?? '')
  if (!isTokenShape(token)) return res.status(400).json({ error: 'This reset link is not valid. Request a new one.', code: 'invalid' })
  const client = await pool.connect()
  let open = false
  try {
    await client.query('BEGIN')
    open = true
    const stop = async (status, body) => { await client.query('ROLLBACK'); open = false; return res.status(status).json(body) }
    const { rows } = await client.query(
      `SELECT r.user_id, r.used_at, r.expires_at <= now() AS expired, u.email, u.name
       FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = $1 FOR UPDATE OF r`,
      [hashToken(token)]
    )
    const reset = rows[0]
    if (!reset) return await stop(400, { error: 'This reset link is not valid. Request a new one.', code: 'invalid' })
    if (reset.used_at) return await stop(410, { error: 'This reset link has already been used. Request a new one if you still need it.', code: 'used' })
    if (reset.expired) return await stop(410, { error: 'This reset link has expired. Request a new one.', code: 'expired' })
    const weakness = passwordProblem(password, reset)
    if (weakness) return await stop(400, { error: weakness, field: 'password' })
    await client.query(
      'UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1',
      [reset.user_id, await bcrypt.hash(password, 10)]
    )
    await client.query('UPDATE password_resets SET used_at = now() WHERE token_hash = $1', [hashToken(token)])
    await client.query("DELETE FROM email_suppressions WHERE email = (SELECT lower(email) FROM users WHERE id = $1) AND reason <> 'spam'", [reset.user_id])
    await client.query('DELETE FROM password_resets WHERE user_id = $1 AND used_at IS NULL', [reset.user_id])
    await client.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [reset.user_id])
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       VALUES ($1::int, 'account.password_reset', 'user', $1::text, '{"source": "email"}'::jsonb)`,
      [reset.user_id]
    )
    await client.query('COMMIT')
    open = false
    res.json({ message: 'Password changed. Log in with your new password.', email: reset.email })
  } catch (err) {
    if (open) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.post('/api/auth/resend-verification', verifyLimiter, resendLimiter, async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (emailProblem(email)) return res.status(400).json({ error: 'Enter a valid email address', field: 'email' })
  if (REQUIRE_EMAIL_VERIFICATION) {
    const { rows } = await pool.query(
      `SELECT u.* FROM users u WHERE u.email = $1 AND u.email_verified_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM email_verifications v WHERE v.user_id = u.id AND v.created_at > now() - interval '60 seconds')`,
      [email]
    )
    // Sent in the background so the reply does not wait for (or reveal) the delivery.
    if (rows[0]) inBackground(sendVerification(rows[0], req), 'verification_email_failed', { userId: rows[0].id })
  }
  res.json({ message: 'If that address has an account waiting for confirmation, a new link is on its way.' })
})

app.post('/api/auth/logout', auth, async (req, res) => {
  await pool.query('UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [req.sessionId])
  clearSessionCookie(req, res)
  res.status(204).end()
})

app.post('/api/auth/cookie', auth, async (req, res) => {
  const { token, viaCookie } = readSessionToken(req)
  if (viaCookie) return res.status(204).end()
  const { rows } = await pool.query('SELECT remember, expires_at FROM auth_sessions WHERE id = $1', [req.sessionId])
  const persistMs = rows[0]?.remember ? Math.max(0, new Date(rows[0].expires_at).getTime() - Date.now()) : null
  res.cookie(cookieNameFor(req), token, cookieOptions({ secure: cookieSecure(req), maxAgeMs: persistMs }))
  res.status(204).end()
})

app.get('/api/auth/me', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.*, COALESCE(up.institution, '') AS institution, COALESCE(up.department, '') AS department,
      COALESCE(up.research_interests, '{}') AS research_interests, COALESCE(up.bio, '') AS bio,
      COALESCE(up.skills, '{}') AS skills, COALESCE(up.links, '[]'::jsonb) AS links,
      COALESCE(up.ui_colors, '{}'::jsonb) AS ui_colors,
      (SELECT count(*)::int FROM posts WHERE user_id = u.id) AS post_count,
      (SELECT count(*)::int FROM papers p WHERE (p.user_id = u.id OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', u.id))) AND p.status = 'published') AS paper_count,
      (SELECT count(*)::int FROM follows WHERE followee_id = u.id) AS follower_count,
      (SELECT count(*)::int FROM follows WHERE follower_id = u.id) AS following_count
     FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id WHERE u.id = $1`,
    [req.userId]
  )
  if (!rows[0]) return res.status(401).json({ error: 'Please log in again' })
  const { post_count, paper_count, follower_count, following_count, ui_colors } = rows[0]
  res.json({ ...publicUser(rows[0]), post_count, paper_count, follower_count, following_count, ui_colors })
})

app.put('/api/auth/me', auth, async (req, res) => {
  let profile
  try {
    profile = validateProfileUpdate(req.body ?? {})
  } catch (err) {
    if (err.field) return res.status(400).json({ error: err.message, field: err.field })
    throw err
  }

  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true
    await client.query('UPDATE users SET name = $2 WHERE id = $1', [req.userId, profile.name])
    await client.query(
      `INSERT INTO user_profiles (user_id, institution, department, research_interests, bio, skills, links)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       ON CONFLICT (user_id) DO UPDATE SET institution = EXCLUDED.institution,
         department = EXCLUDED.department, research_interests = EXCLUDED.research_interests,
         bio = EXCLUDED.bio, skills = EXCLUDED.skills, links = EXCLUDED.links, updated_at = now()`,
      [req.userId, profile.institution, profile.department, profile.research_interests,
        profile.bio, profile.skills, JSON.stringify(profile.links)]
    )
    await client.query('COMMIT')
    transactionStarted = false
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  const { rows } = await pool.query(
    `SELECT u.*, up.institution, up.department, up.research_interests, up.bio, up.skills, up.links,
      (SELECT count(*)::int FROM posts WHERE user_id = u.id) AS post_count
     FROM users u JOIN user_profiles up ON up.user_id = u.id WHERE u.id = $1`,
    [req.userId]
  )
  res.json({ ...publicUser(rows[0]), post_count: rows[0].post_count })
})

app.put('/api/auth/me/role', auth, writeLimiter, async (req, res) => {
  const role = req.body?.role
  if (!['user', 'author'].includes(role)) return res.status(400).json({ error: 'Account type must be member or author', field: 'role' })
  const { rows } = await pool.query(
    `WITH old AS (SELECT role FROM users WHERE id = $1),
      changed AS (
        UPDATE users SET role = $2 WHERE id = $1 AND role IN ('user', 'author') AND role <> $2 RETURNING role
      ), logged AS (
        INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
        SELECT $1, 'account.role_change', 'user', $1::text, jsonb_build_object('from', (SELECT role FROM old), 'to', $2::text)
        FROM changed RETURNING id
      )
     SELECT (SELECT role FROM old) AS before, (SELECT role FROM changed) AS after`,
    [req.userId, role]
  )
  const { before, after } = rows[0]
  if (!['user', 'author'].includes(before)) {
    return res.status(403).json({ error: 'Moderator and admin roles are managed by an administrator' })
  }
  res.json({ role: after ?? before })
})

app.put('/api/auth/me/password', auth, passwordLimiter, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? '')
  const newPassword = String(req.body?.newPassword ?? '')
  const { rows } = await pool.query('SELECT password_hash, email, name FROM users WHERE id = $1', [req.userId])
  const weakness = passwordProblem(newPassword, rows[0])
  if (weakness) return res.status(400).json({ error: weakness, field: 'newPassword' })
  if (!rows[0] || !await bcrypt.compare(currentPassword, rows[0].password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect', field: 'currentPassword' })
  }
  if (await bcrypt.compare(newPassword, rows[0].password_hash)) {
    return res.status(400).json({ error: 'Choose a password you have not used here before', field: 'newPassword' })
  }
  const hash = await bcrypt.hash(newPassword, 10)
  await pool.query(
    `WITH updated AS (UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id)
     UPDATE auth_sessions SET revoked_at = now()
     WHERE user_id IN (SELECT id FROM updated) AND id <> $3 AND revoked_at IS NULL`,
    [req.userId, hash, req.sessionId]
  )
  res.status(204).end()
})

app.get('/api/auth/sessions', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, created_at, last_seen_at, expires_at, user_agent, remember FROM auth_sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY (id = $2) DESC, last_seen_at DESC LIMIT 50`,
    [req.userId, req.sessionId]
  )
  res.json(rows.map(({ user_agent, ...session }) => ({
    ...session,
    device: describeDevice(user_agent),
    current: session.id === req.sessionId,
  })))
})

app.delete('/api/auth/sessions', auth, async (req, res) => {
  const { rowCount } = await pool.query(
    'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL',
    [req.userId, req.sessionId]
  )
  res.json({ revoked: rowCount })
})

app.delete('/api/auth/sessions/:id', auth, async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'Session not found' })
  const { rowCount } = await pool.query(
    'UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL',
    [req.params.id, req.userId]
  )
  if (!rowCount) return res.status(404).json({ error: 'Session not found' })
  res.status(204).end()
})

app.delete('/api/auth/me', auth, passwordLimiter, async (req, res) => {
  const password = String(req.body?.password ?? '')
  const { rows } = await pool.query('SELECT password_hash, role FROM users WHERE id = $1', [req.userId])
  if (!rows[0] || !await bcrypt.compare(password, rows[0].password_hash)) {
    return res.status(400).json({ error: 'Password is incorrect', field: 'password' })
  }
  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true
    if (rows[0].role === 'admin') {
      await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE')
      const admins = await client.query("SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND id <> $1", [req.userId])
      if (!admins.rows[0].n) {
        await client.query('ROLLBACK')
        transactionStarted = false
        return res.status(409).json({ error: 'Promote another admin before deleting the only admin account' })
      }
    }
    await client.query('DELETE FROM events WHERE created_by = $1', [req.userId])
    await client.query('DELETE FROM communities WHERE created_by = $1', [req.userId])
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       VALUES (NULL, 'account.delete', 'user', $1::text, jsonb_build_object('role', $2::text))`,
      [req.userId, rows[0].role]
    )
    await client.query('DELETE FROM users WHERE id = $1', [req.userId])
    await client.query('COMMIT')
    transactionStarted = false
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  clearSessionCookie(req, res)
  res.status(204).end()
})

app.get('/api/communities', auth, async (req, res) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1))
  const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20))
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : ''
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const { rows } = await pool.query(`
    SELECT c.id, c.name, c.description, c.category, c.created_at, creator.name AS creator_name,
      (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
      EXISTS (SELECT 1 FROM community_members mine WHERE mine.community_id = c.id AND mine.user_id = $4) AS joined,
      (SELECT role FROM community_members mine WHERE mine.community_id = c.id AND mine.user_id = $4) AS membership_role,
      (SELECT count(*)::int FROM community_posts cp WHERE cp.community_id = c.id) AS post_count,
      COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url) ORDER BY p.joined_at)
        FROM (SELECT u.id, u.name, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url, cm.joined_at
          FROM community_members cm JOIN users u ON u.id = cm.user_id WHERE cm.community_id = c.id ORDER BY cm.joined_at LIMIT 4) p), '[]'::json) AS members
    FROM communities c JOIN users creator ON creator.id = c.created_by
    WHERE $1 = '' OR c.name ILIKE $2 OR c.description ILIKE $2 OR c.category ILIKE $2
    ORDER BY c.created_at DESC, c.id DESC LIMIT $3 OFFSET $5`,
  [q, pattern, limit, req.userId, (page - 1) * limit])
  res.json({ items: rows, page, limit, hasMore: rows.length === limit })
})

app.post('/api/communities', auth, writeLimiter, async (req, res) => {
  let community
  try { community = validateCommunity(req.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inserted = await client.query(`INSERT INTO communities (name, description, category, created_by)
      VALUES ($1, $2, $3, $4) RETURNING id, name, description, category, created_at`,
    [community.name, community.description, community.category, req.userId])
    await client.query("INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'owner')", [inserted.rows[0].id, req.userId])
    await client.query('COMMIT')
    res.status(201).json({ ...inserted.rows[0], member_count: 1, joined: true, post_count: 0 })
  } catch (err) {
    await client.query('ROLLBACK')
    if (err.code === '23505') return res.status(409).json({ error: 'A community with this name already exists', field: 'name' })
    throw err
  } finally { client.release() }
})

app.get('/api/communities/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  const { rows } = await pool.query(`SELECT c.id, c.name, c.description, c.category, c.created_at,
      creator.name AS creator_name,
      (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
      (SELECT count(*)::int FROM community_posts cp WHERE cp.community_id = c.id) AS post_count,
      (SELECT role FROM community_members mine WHERE mine.community_id = c.id AND mine.user_id = $2) AS membership_role
    FROM communities c JOIN users creator ON creator.id = c.created_by WHERE c.id = $1`, [req.params.id, req.userId])
  if (!rows[0]) return res.status(404).json({ error: 'Community not found' })
  res.json(rows[0])
})

app.get('/api/communities/:id/members', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  const { rows } = await pool.query(`SELECT cm.user_id, cm.role, cm.joined_at, u.name,
      u.profile_image_id
    FROM community_members cm JOIN users u ON u.id = cm.user_id
    WHERE cm.community_id = $1
    ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, cm.joined_at
    LIMIT 100`, [req.params.id])
  const exists = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
  if (!exists.rowCount) return res.status(404).json({ error: 'Community not found' })
  res.json(rows.map(({ profile_image_id, ...member }) => ({
    ...member,
    avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null,
  })))
})

app.patch('/api/communities/:id/members/:userId/role', auth, async (req, res) => {
  if (!isPgBigId(req.params.id) || !isPgId(req.params.userId)) return res.status(404).json({ error: 'Community member not found' })
  const role = req.body?.role
  if (!['moderator', 'member'].includes(role)) return res.status(400).json({ error: 'Role must be moderator or member' })
  const { rows } = await pool.query(`
    WITH changed AS (
      UPDATE community_members cm SET role = $4
      WHERE cm.community_id = $1 AND cm.user_id = $2 AND cm.role <> 'owner'
        AND EXISTS (SELECT 1 FROM communities c WHERE c.id = $1 AND (c.created_by = $3 OR EXISTS (SELECT 1 FROM users u WHERE u.id = $3 AND u.role IN ('admin', 'moderator'))))
      RETURNING cm.community_id, cm.user_id, cm.role
    ), logged AS (
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      SELECT $3, 'community.member_role_changed', 'community_member', user_id::text,
        jsonb_build_object('communityId', community_id, 'role', role) FROM changed RETURNING id
    ) SELECT * FROM changed`, [req.params.id, req.params.userId, req.userId, role])
  if (!rows[0]) {
    const { rows: membership } = await pool.query('SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2', [req.params.id, req.params.userId])
    if (!membership[0]) return res.status(404).json({ error: 'Community member not found' })
    if (membership[0].role === 'owner') return res.status(409).json({ error: 'The community owner role cannot be changed here' })
    return res.status(403).json({ error: 'Only the community owner or a platform moderator can change roles' })
  }
  res.json(rows[0])
})

app.patch('/api/communities/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  let community
  try { community = validateCommunity(req.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const { rows } = await pool.query(`UPDATE communities c SET name = $3, description = $4, category = $5, updated_at = now()
    WHERE c.id = $1 AND (c.created_by = $2 OR EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.role IN ('admin', 'moderator')))
    RETURNING c.id, c.name, c.description, c.category, c.updated_at`,
  [req.params.id, req.userId, community.name, community.description, community.category])
  if (!rows[0]) {
    const exists = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
    return res.status(exists.rowCount ? 403 : 404).json({ error: exists.rowCount ? 'Community owner or moderator access required' : 'Community not found' })
  }
  res.json(rows[0])
})

app.put('/api/communities/:id/membership', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  if (typeof req.body?.joined !== 'boolean') return res.status(400).json({ error: 'joined must be a boolean' })
  if (req.body.joined) {
    const { rows } = await pool.query(`INSERT INTO community_members (community_id, user_id)
      SELECT id, $2 FROM communities WHERE id = $1
      ON CONFLICT (community_id, user_id) DO UPDATE SET user_id = EXCLUDED.user_id
      RETURNING community_id`, [req.params.id, req.userId])
    if (!rows[0]) return res.status(404).json({ error: 'Community not found' })
    return res.json({ joined: true })
  }
  const { rows } = await pool.query(`DELETE FROM community_members
    WHERE community_id = $1 AND user_id = $2 AND role <> 'owner' RETURNING community_id`, [req.params.id, req.userId])
  if (rows[0]) return res.json({ joined: false })
  const { rows: communityRows } = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
  if (!communityRows[0]) return res.status(404).json({ error: 'Community not found' })
  const { rows: memberRows } = await pool.query('SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2', [req.params.id, req.userId])
  if (memberRows[0]?.role === 'owner') return res.status(409).json({ error: 'The community owner cannot leave before transferring ownership' })
  return res.json({ joined: false })
})

app.delete('/api/communities/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  const { rows } = await pool.query(`
    WITH target AS (
      SELECT c.id, c.name, (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count
      FROM communities c
      WHERE c.id = $1 AND EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = $2 AND cm.role = 'owner')
    ), logged AS (
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      SELECT $2, 'community.disband', 'community', id::text, jsonb_build_object('name', name, 'memberCount', member_count) FROM target
    ), removed AS (
      DELETE FROM communities c USING target WHERE c.id = target.id RETURNING c.id
    ) SELECT id FROM removed`, [req.params.id, req.userId])
  if (rows[0]) return res.status(204).end()
  const exists = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
  if (!exists.rowCount) return res.status(404).json({ error: 'Community not found' })
  res.status(403).json({ error: 'Only the community owner can disband it' })
})

app.get('/api/communities/:id/posts', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1))
  const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20))
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT cp.id, cp.community_id, cp.user_id, cp.body, cp.created_at, cp.updated_at,
        u.name AS author_name, u.profile_image_id,
        (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = cp.community_id) AS member_count
      FROM community_posts cp JOIN users u ON u.id = cp.user_id
      WHERE cp.community_id = $1 ORDER BY cp.created_at DESC, cp.id DESC LIMIT $2 OFFSET $3`,
    [req.params.id, limit, (page - 1) * limit]),
    pool.query('SELECT count(*)::int AS total FROM community_posts WHERE community_id = $1', [req.params.id]),
  ])
  const exists = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
  if (!exists.rowCount) return res.status(404).json({ error: 'Community not found' })
  res.json({ items: rows.map(({ profile_image_id, ...post }) => ({ ...post, author_avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null })), page, limit, total: countResult.rows[0].total, hasMore: page * limit < countResult.rows[0].total })
})

app.post('/api/communities/:id/posts', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Community not found' })
  let body
  try { body = validateCommunityPost(req.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const { rows } = await pool.query(`INSERT INTO community_posts (community_id, user_id, body)
    SELECT cm.community_id, cm.user_id, $3 FROM community_members cm WHERE cm.community_id = $1 AND cm.user_id = $2
    RETURNING id, community_id, user_id, body, created_at, updated_at`, [req.params.id, req.userId, body])
  if (rows[0]) return res.status(201).json(rows[0])
  const { rows: exists } = await pool.query('SELECT 1 FROM communities WHERE id = $1', [req.params.id])
  return res.status(exists[0] ? 403 : 404).json({ error: exists[0] ? 'Join the community to post' : 'Community not found' })
})

app.delete('/api/communities/:communityId/posts/:postId', auth, async (req, res) => {
  if (!isPgBigId(req.params.communityId) || !isPgBigId(req.params.postId)) return res.status(404).json({ error: 'Community post not found' })
  const { rows } = await pool.query(`DELETE FROM community_posts cp WHERE cp.id = $1 AND cp.community_id = $2
    AND (cp.user_id = $3 OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = cp.community_id AND cm.user_id = $3 AND cm.role IN ('owner', 'moderator'))
      OR EXISTS (SELECT 1 FROM users u WHERE u.id = $3 AND u.role IN ('admin', 'moderator')))
    RETURNING cp.id`, [req.params.postId, req.params.communityId, req.userId])
  if (!rows[0]) return res.status(404).json({ error: 'Community post not found' })
  res.status(204).end()
})

app.get('/api/users/search', optionalAuth, async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 100)
  if (!q) return res.json([])
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const { rows } = await pool.query(
    `SELECT u.id, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role, u.profile_image_id,
      COALESCE(up.institution, '') AS institution, COALESCE(up.department, '') AS department
     FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE ($2::integer IS NOT NULL OR u.blocked_at IS NULL)
       AND (u.name ILIKE $1 OR up.institution ILIKE $1 OR up.department ILIKE $1
       OR array_to_string(up.research_interests, ' ') ILIKE $1)
     ORDER BY u.name LIMIT 20`,
    [pattern, req.userId ?? null]
  )
  res.json(rows.map(({ profile_image_id, ...user }) => ({
    ...user,
    avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null,
  })))
})

app.get('/api/users/friends', auth, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : ''
  const { rows } = await pool.query(
    `SELECT u.id, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
       COALESCE(up.institution, '') AS institution
     FROM follows mine JOIN follows theirs ON theirs.follower_id = mine.followee_id AND theirs.followee_id = mine.follower_id
     JOIN users u ON u.id = mine.followee_id LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE mine.follower_id = $1 AND ($2 = '' OR u.name ILIKE $3)
     ORDER BY lower(u.name) LIMIT 200`,
    [req.userId, q, `%${q.replace(/[\\%_]/g, '\\$&')}%`]
  )
  res.json(rows)
})

// Leaderboard (PR #18): points for posts (+3), likes received (+1), comments on other people's posts (+1)
// and published papers (+5) since the start of the week (Monday) or month, in India time.
const leaderboard = (unit) => async (_req, res) => {
  const { rows } = await pool.query(
    `WITH period AS (
       SELECT date_trunc($1, now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AS start_at
     ),
     post_scores AS (
       SELECT p.user_id, count(*)::int AS posts FROM posts p, period WHERE p.created_at >= period.start_at GROUP BY p.user_id
     ),
     like_scores AS (
       SELECT p.user_id, count(*)::int AS likes_received
       FROM likes l JOIN posts p ON p.id = l.post_id, period
       WHERE l.created_at >= period.start_at AND l.user_id <> p.user_id GROUP BY p.user_id
     ),
     comment_scores AS (
       SELECT c.user_id, count(*)::int AS comments
       FROM comments c JOIN posts p ON p.id = c.post_id, period
       WHERE c.created_at >= period.start_at AND c.user_id <> p.user_id GROUP BY c.user_id
     ),
     paper_scores AS (
       SELECT p.user_id, count(*)::int AS research_papers
       FROM papers p, period WHERE p.status = 'published' AND p.published_at >= period.start_at GROUP BY p.user_id
     ),
     totals AS (
       SELECT u.id, u.name,
         CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
         COALESCE(ps.posts, 0) AS posts, COALESCE(ls.likes_received, 0) AS likes_received,
         COALESCE(cs.comments, 0) AS comments, COALESCE(rs.research_papers, 0) AS research_papers,
         COALESCE(ps.posts, 0) * 3 + COALESCE(ls.likes_received, 0) + COALESCE(cs.comments, 0) + COALESCE(rs.research_papers, 0) * 5 AS score
       FROM users u
       LEFT JOIN post_scores ps ON ps.user_id = u.id
       LEFT JOIN like_scores ls ON ls.user_id = u.id
       LEFT JOIN comment_scores cs ON cs.user_id = u.id
       LEFT JOIN paper_scores rs ON rs.user_id = u.id
       WHERE u.blocked_at IS NULL AND NOT u.hide_from_leaderboard
     )
     SELECT row_number() OVER (ORDER BY score DESC, research_papers DESC, likes_received DESC, posts DESC, name ASC)::int AS rank,
       id, name, avatar_url, posts, likes_received, comments, research_papers, score
     FROM totals WHERE score > 0 ORDER BY rank LIMIT 50`,
    [unit],
  )
  res.json({ period: unit === 'week' ? 'weekly' : 'monthly', leaderboard: rows })
}
app.get('/api/leaderboard', auth, leaderboard('week'))
app.get('/api/leaderboard/monthly', auth, leaderboard('month'))

// Collections (PR #2): saved posts and papers in personal folders.
async function ensureUnsortedFolder(userId) {
  const { rows } = await pool.query(
    `INSERT INTO save_folders (user_id, name, is_default) VALUES ($1, 'Unsorted', true)
     ON CONFLICT (user_id) WHERE is_default DO UPDATE SET updated_at = save_folders.updated_at
     RETURNING id, name, is_default`, [userId]
  )
  return rows[0]
}

app.get('/api/saved/folders', auth, async (req, res) => {
  await ensureUnsortedFolder(req.userId)
  const { rows } = await pool.query(`
    SELECT f.id, f.name, f.is_default, f.created_at,
      count(si.id)::int AS item_count
    FROM save_folders f LEFT JOIN saved_items si ON si.folder_id = f.id
    WHERE f.user_id = $1 GROUP BY f.id ORDER BY f.is_default DESC, lower(f.name)`, [req.userId])
  res.json(rows)
})

app.post('/api/saved/folders', auth, async (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  if (!name || name.length > 80) return res.status(400).json({ error: 'Folder name must be 1 to 80 characters' })
  try {
    const { rows } = await pool.query('INSERT INTO save_folders (user_id, name) VALUES ($1, $2) RETURNING id, name, is_default, created_at', [req.userId, name])
    res.status(201).json({ ...rows[0], item_count: 0 })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'You already have a folder with this name' })
    throw err
  }
})

app.patch('/api/saved/folders/:id', auth, async (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Folder not found' })
  if (!name || name.length > 80) return res.status(400).json({ error: 'Folder name must be 1 to 80 characters' })
  try {
    const { rows } = await pool.query('UPDATE save_folders SET name = $1, updated_at = now() WHERE id = $2 AND user_id = $3 AND NOT is_default RETURNING id, name, is_default, updated_at', [name, req.params.id, req.userId])
    if (!rows[0]) return res.status(404).json({ error: 'Folder not found or cannot be renamed' })
    res.json(rows[0])
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'You already have a folder with this name' })
    throw err
  }
})

app.delete('/api/saved/folders/:id', auth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Folder not found' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const folder = await client.query('SELECT id, is_default FROM save_folders WHERE id = $1 AND user_id = $2 FOR UPDATE', [req.params.id, req.userId])
    if (!folder.rows[0] || folder.rows[0].is_default) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Folder not found or cannot be deleted' })
    }
    const unsorted = await client.query('SELECT id FROM save_folders WHERE user_id = $1 AND is_default FOR UPDATE', [req.userId])
    await client.query(`DELETE FROM saved_items old WHERE old.folder_id = $1 AND EXISTS (
      SELECT 1 FROM saved_items existing WHERE existing.folder_id = $2
        AND ((old.post_id IS NOT NULL AND existing.post_id = old.post_id) OR (old.paper_id IS NOT NULL AND existing.paper_id = old.paper_id)))`, [req.params.id, unsorted.rows[0].id])
    await client.query('UPDATE saved_items SET folder_id = $1 WHERE folder_id = $2', [unsorted.rows[0].id, req.params.id])
    await client.query('DELETE FROM save_folders WHERE id = $1', [req.params.id])
    await client.query('COMMIT')
    res.status(204).end()
  } catch (err) { await client.query('ROLLBACK'); throw err } finally { client.release() }
})

const savedItemSelect = `
  SELECT si.id, si.folder_id, sf.name AS folder_name, sf.is_default AS folder_is_default, si.created_at AS saved_at,
    CASE WHEN si.post_id IS NOT NULL THEN 'post' ELSE 'paper' END AS item_type,
    si.post_id, si.paper_id,
    CASE WHEN si.post_id IS NOT NULL THEN json_build_object('id', p.id, 'body', p.body, 'image_id', p.image_id, 'created_at', p.created_at, 'user_id', p.user_id, 'author_name', pu.name, 'author_role', pu.role, 'author_avatar_url', CASE WHEN pu.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || pu.profile_image_id::text END)
      ELSE json_build_object('id', rp.id, 'title', rp.title, 'abstract', rp.abstract, 'authors', rp.authors, 'domain', rp.domain, 'tags', rp.tags, 'doi', rp.doi, 'created_at', rp.created_at, 'reviewed_at', rp.reviewed_at, 'published_at', rp.published_at, 'user_id', rp.user_id, 'author_name', ru.name, 'author_role', ru.role) END AS content
  FROM saved_items si JOIN save_folders sf ON sf.id = si.folder_id
  LEFT JOIN posts p ON p.id = si.post_id LEFT JOIN users pu ON pu.id = p.user_id
  LEFT JOIN papers rp ON rp.id = si.paper_id LEFT JOIN users ru ON ru.id = rp.user_id`

app.get('/api/saved/items', auth, async (req, res) => {
  await ensureUnsortedFolder(req.userId)
  const folder = req.query.folder && /^\d+$/.test(req.query.folder) ? req.query.folder : null
  const type = ['post', 'paper'].includes(req.query.type) ? req.query.type : null
  const { rows } = await pool.query(`${savedItemSelect}
    WHERE si.user_id = $1 ${folder ? 'AND si.folder_id = $2' : ''} ${type === 'post' ? 'AND si.post_id IS NOT NULL' : type === 'paper' ? 'AND si.paper_id IS NOT NULL' : ''}
    AND (si.post_id IS NOT NULL OR rp.status = 'published') ORDER BY si.created_at DESC LIMIT 200`, folder ? [req.userId, folder] : [req.userId])
  res.json(rows)
})

app.post('/api/saved/items', auth, async (req, res) => {
  const type = req.body?.item_type
  const itemId = String(req.body?.item_id ?? '')
  const folderId = String(req.body?.folder_id ?? '')
  if (!['post', 'paper'].includes(type) || !/^\d+$/.test(itemId) || !/^\d+$/.test(folderId)) return res.status(400).json({ error: 'Invalid saved item' })
  const owner = await pool.query('SELECT id FROM save_folders WHERE id = $1 AND user_id = $2', [folderId, req.userId])
  if (!owner.rows[0]) return res.status(404).json({ error: 'Folder not found' })
  const source = type === 'post'
    ? await pool.query('SELECT id FROM posts WHERE id = $1', [itemId])
    : await pool.query("SELECT id FROM papers WHERE id = $1 AND status = 'published'", [itemId])
  if (!source.rows[0]) return res.status(404).json({ error: 'Content not found' })
  const column = type === 'post' ? 'post_id' : 'paper_id'
  const { rows } = await pool.query(`INSERT INTO saved_items (user_id, folder_id, ${column}) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id`, [req.userId, folderId, itemId])
  const result = await pool.query(`${savedItemSelect} WHERE si.user_id = $1 AND si.id = $2`, [req.userId, rows[0]?.id ?? (await pool.query(`SELECT id FROM saved_items WHERE user_id = $1 AND folder_id = $2 AND ${column} = $3`, [req.userId, folderId, itemId])).rows[0].id])
  res.status(rows[0] ? 201 : 200).json(result.rows[0])
})

app.patch('/api/saved/items/:id', auth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id) || !/^\d+$/.test(String(req.body?.folder_id ?? ''))) return res.status(400).json({ error: 'Invalid saved item or folder' })
  const { rows } = await pool.query(`UPDATE saved_items si SET folder_id = $1 FROM save_folders sf
    WHERE si.id = $2 AND si.user_id = $3 AND sf.id = $1 AND sf.user_id = $3 RETURNING si.id`, [req.body.folder_id, req.params.id, req.userId])
  if (!rows[0]) return res.status(404).json({ error: 'Saved item or folder not found' })
  const result = await pool.query(`${savedItemSelect} WHERE si.user_id = $1 AND si.id = $2`, [req.userId, req.params.id])
  res.json(result.rows[0])
})

app.delete('/api/saved/items/:id', auth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Saved item not found' })
  const { rowCount } = await pool.query('DELETE FROM saved_items WHERE id = $1 AND user_id = $2', [req.params.id, req.userId])
  if (!rowCount) return res.status(404).json({ error: 'Saved item not found' })
  res.status(204).end()
})

// Researcher matching (PR #24): AI smart-fill (Gemini, optional key), interests, matches and collaboration requests.
app.post('/api/researchers/profile/smart-fill', auth, async (req, res) => {
  try {
    // Fetch ALL papers uploaded by the logged-in researcher
    const { rows: papers } = await pool.query(
      `SELECT
         id, title, abstract, doi, domain, tags,
         authors, additional_notes, pdf_data
       FROM papers
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.userId]
    )

    if (papers.length === 0) {
      return res.status(400).json({
        error: 'Upload at least one research paper before using Smart Fill.'
      })
    }

    // Extract text from every uploaded PDF
    const paperInformation = []

    for (const paper of papers) {
      let extractedText = ''

      try {
        extractedText = await extractProfilePdfText(paper.pdf_data)
      } catch (error) {
        console.error(`PDF extraction failed for paper ${paper.id}:`, error.message)
      }

      paperInformation.push({
        title: paper.title,
        abstract: paper.abstract,
        doi: paper.doi,
        domain: paper.domain,
        tags: paper.tags,
        authors: paper.authors,
        additional_notes: paper.additional_notes,
        extracted_text: extractedText.slice(0, 10000)
      })
    }

    // Prepare information for Gemini
    const prompt = `
You are an AI research profile assistant.

Analyse the following research papers and suggest profile information
for the researcher.

PAPERS:
${JSON.stringify(paperInformation)}

Return ONLY a valid JSON object with these fields:

{
  "bio": "A concise professional researcher biography",
  "institution": "Institution only if explicitly supported by the papers, otherwise empty string",
  "research_domain": "Main research domain supported by the papers",
  "skills": ["Evidence-based technical and research skills"],
  "projects": "Research projects explicitly identified in the papers",
  "publications": "Titles and publication details supported by the paper information"
}

IMPORTANT RULES:
1. Do not invent qualifications, institutions, skills or experience.
2. Do not assume an author belongs to an institution unless clearly stated.
3. Do not describe pending or rejected submissions as published papers.
4. Do not invent project names or publication details.
5. Use empty strings or empty arrays when information is unavailable.
6. Base every suggestion on the supplied paper information.
7. Keep the biography concise and professional.
`

    const aiResponse = await generateWithGemini(prompt)

    // Convert Gemini's JSON response into an object
    const suggestions = JSON.parse(aiResponse)

    if (
      typeof suggestions !== 'object' ||
      suggestions === null ||
      Array.isArray(suggestions)
    ) {
      throw new Error('Gemini returned an invalid profile format')
    }

    res.json({
      message: 'Smart Fill suggestions generated successfully',
      paperCount: papers.length,
      suggestions
    })

  } catch (error) {
    console.error('Smart Fill error:', error)

    res.status(500).json({
      error: error.message || 'Unable to generate profile suggestions'
    })
  }
})

app.get('/api/researchers/interests', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT interest
     FROM research_interests
     WHERE user_id = $1
     ORDER BY interest`,
    [req.userId]
  )
  res.json(rows.map((row) => row.interest))
})

app.put('/api/researchers/interests', auth, async (req, res) => {
  const raw = req.body?.interests

  if (!Array.isArray(raw)) {
    return res.status(400).json({ error: 'Interests must be a list' })
  }

  if (raw.length > 30) {
    return res.status(400).json({ error: 'You can add up to 30 interests' })
  }

  const interests = [...new Set(
    raw
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim().replace(/\s+/g, ' '))
      .filter((item) => item.length > 0)
      .map((item) => item.slice(0, 80))
      .map((item) => item.toLowerCase())
  )]

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      'DELETE FROM research_interests WHERE user_id = $1',
      [req.userId]
    )

    for (const interest of interests) {
      await client.query(
        'INSERT INTO research_interests (user_id, interest) VALUES ($1, $2)',
        [req.userId, interest]
      )
    }

    await client.query('COMMIT')
    res.json({ interests })
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.get('/api/researchers/matches', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT
       u.id,
       u.name,
       u.role,
       CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
       COALESCE(rp.institution, '') AS institution,
       COALESCE(rp.research_domain, '') AS research_domain,
       COALESCE(rp.availability, 'open') AS availability,
       COALESCE(rp.skills, '{}') AS skills,
       array_agg(ri.interest ORDER BY ri.interest) AS shared_interests,
       count(*)::int AS match_count
     FROM users u
     JOIN research_interests ri ON ri.user_id = u.id
     LEFT JOIN researcher_profiles rp ON rp.user_id = u.id
     WHERE u.id <> $1 AND u.blocked_at IS NULL
       AND lower(ri.interest) IN (
         SELECT lower(interest)
         FROM research_interests
         WHERE user_id = $1
       )
     GROUP BY
       u.id,
       u.name,
       u.role,
       u.profile_image_id,
       rp.institution,
       rp.research_domain,
       rp.availability,
       rp.skills
     ORDER BY match_count DESC, u.name ASC
     LIMIT 100`,
    [req.userId]
  )

  res.json(rows)
})

app.get('/api/collaborations', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT
       cr.id,
       cr.sender_id,
       sender.name AS sender_name,
       CASE WHEN sender.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || sender.profile_image_id::text END AS sender_avatar_url,
       cr.receiver_id,
       receiver.name AS receiver_name,
       CASE WHEN receiver.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || receiver.profile_image_id::text END AS receiver_avatar_url,
       cr.status,
       cr.created_at,
       cr.updated_at
     FROM collaboration_requests cr
     JOIN users sender ON sender.id = cr.sender_id
     JOIN users receiver ON receiver.id = cr.receiver_id
     WHERE cr.sender_id = $1 OR cr.receiver_id = $1
     ORDER BY cr.created_at DESC`,
    [req.userId]
  )

  res.json(rows)
})

app.post('/api/collaborations', auth, async (req, res) => {
  const receiverId = Number(req.body?.receiverId)

  if (!Number.isSafeInteger(receiverId) || receiverId <= 0) {
    return res.status(400).json({ error: 'A valid researcher ID is required' })
  }

  if (receiverId === Number(req.userId)) {
    return res.status(400).json({ error: 'You cannot request collaboration with yourself' })
  }

  const { rows: users } = await pool.query(
    'SELECT id FROM users WHERE id = $1',
    [receiverId]
  )
  if (!users[0]) {
    return res.status(404).json({ error: 'Researcher not found' })
  }

  const { rows: existing } = await pool.query(
    `SELECT id, status FROM collaboration_requests
     WHERE sender_id = $1 AND receiver_id = $2`,
    [req.userId, receiverId]
  )

  if (existing[0]) {
    return res.status(409).json({
      error: `A collaboration request already exists (${existing[0].status})`
    })
  }

  const { rows } = await pool.query(
    `INSERT INTO collaboration_requests (sender_id, receiver_id)
     VALUES ($1, $2)
     RETURNING id, sender_id, receiver_id, status, created_at`,
    [req.userId, receiverId]
  )

  res.status(201).json(rows[0])
})

// Withdraw a collaboration request you sent that hasn't been answered yet.
app.delete('/api/collaborations/:id', auth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(404).json({ error: 'Collaboration request not found' })
  }
  const { rowCount } = await pool.query(
    `DELETE FROM collaboration_requests
     WHERE id = $1 AND sender_id = $2 AND status = 'pending'`,
    [id, req.userId]
  )
  if (!rowCount) {
    return res.status(404).json({ error: 'Pending collaboration request not found' })
  }
  res.status(204).end()
})

app.patch('/api/collaborations/:id', auth, async (req, res) => {
  const id = Number(req.params.id)
  const status = req.body?.status

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(404).json({ error: 'Collaboration request not found' })
  }

  if (!['accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be accepted or rejected' })
  }

  const { rows } = await pool.query(
    `UPDATE collaboration_requests
     SET status = $1, updated_at = now()
     WHERE id = $2
       AND receiver_id = $3
       AND status = 'pending'
     RETURNING id, sender_id, receiver_id, status, updated_at`,
    [status, id, req.userId]
  )

  if (!rows[0]) {
    return res.status(404).json({
      error: 'Pending collaboration request not found'
    })
  }

  res.json(rows[0])
})

app.get('/api/researchers/profile', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT
       u.id AS user_id,
       u.name,
       u.role,
       COALESCE(rp.bio, '') AS bio,
       COALESCE(rp.institution, '') AS institution,
       COALESCE(rp.research_domain, '') AS research_domain,
       COALESCE(rp.skills, '{}') AS skills,
       COALESCE(rp.projects, '') AS projects,
       COALESCE(rp.publications, '') AS publications,
       COALESCE(rp.availability, 'open') AS availability
     FROM users u
     LEFT JOIN researcher_profiles rp ON rp.user_id = u.id
     WHERE u.id = $1`,
    [req.userId]
  )

  res.json(rows[0])
})

app.put('/api/researchers/profile', auth, async (req, res) => {
  const {
    bio = '',
    institution = '',
    research_domain = '',
    skills = [],
    projects = '',
    publications = '',
    availability = 'open'
  } = req.body || {}

  if (
    typeof bio !== 'string' ||
    typeof institution !== 'string' ||
    typeof research_domain !== 'string' ||
    typeof projects !== 'string' ||
    typeof publications !== 'string'
  ) {
    return res.status(400).json({ error: 'Invalid profile details' })
  }

  if (!Array.isArray(skills) || skills.length > 30) {
    return res.status(400).json({ error: 'Add up to 30 skills' })
  }

  if (!skills.every(skill => typeof skill === 'string')) {
    return res.status(400).json({ error: 'Skills must be text values' })
  }

  if (!['open', 'busy', 'unavailable'].includes(availability)) {
    return res.status(400).json({ error: 'Invalid availability status' })
  }

  const cleanSkills = [...new Set(
    skills
      .map(skill => skill.trim())
      .filter(Boolean)
      .map(skill => skill.slice(0, 60))
  )]

  const values = [
    bio.trim().slice(0, 1000),
    institution.trim().slice(0, 200),
    research_domain.trim().slice(0, 150),
    cleanSkills,
    projects.trim().slice(0, 3000),
    publications.trim().slice(0, 3000),
    availability
  ]

  const { rows } = await pool.query(
    `INSERT INTO researcher_profiles
       (user_id, bio, institution, research_domain, skills,
        projects, publications, availability, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
     ON CONFLICT (user_id)
     DO UPDATE SET
       bio = EXCLUDED.bio,
       institution = EXCLUDED.institution,
       research_domain = EXCLUDED.research_domain,
       skills = EXCLUDED.skills,
       projects = EXCLUDED.projects,
       publications = EXCLUDED.publications,
       availability = EXCLUDED.availability,
       updated_at = now()
     RETURNING *`,
    [req.userId, ...values]
  )

  res.json(rows[0])
})

app.get('/api/researchers/:id/profile', auth, async (req, res) => {
  const researcherId = Number(req.params.id)

  if (!Number.isSafeInteger(researcherId) || researcherId <= 0) {
    return res.status(400).json({ error: 'Invalid researcher ID' })
  }

  const { rows } = await pool.query(
    `SELECT
       u.id AS user_id,
       u.name,
       u.role,
       CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
       COALESCE(rp.bio, '') AS bio,
       COALESCE(rp.institution, '') AS institution,
       COALESCE(rp.research_domain, '') AS research_domain,
       COALESCE(rp.skills, '{}') AS skills,
       COALESCE(rp.projects, '') AS projects,
       COALESCE(rp.publications, '') AS publications,
       COALESCE(rp.availability, 'open') AS availability
     FROM users u
     LEFT JOIN researcher_profiles rp ON rp.user_id = u.id
     WHERE u.id = $1`,
    [researcherId]
  )

  if (!rows[0]) {
    return res.status(404).json({ error: 'Researcher not found' })
  }

  res.json(rows[0])
})

// Paper chat (PR #19): saved chat sessions that answer only from passages of published papers.
// Every query is scoped to the signed-in user's own sessions.
const CHAT_SESSION_COLUMNS = `s.id, s.title, s.paper_id, p.title AS paper_title, s.created_at, s.updated_at`
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `paper-chat:${req.userId}`,
  handler: (_req, res) => res.status(429).json({ error: 'You are asking very quickly. Please wait a minute and try again.' }),
})
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value))
const ownSession = async (sessionId, userId) => (isUuid(sessionId)
  ? (await pool.query(`SELECT ${CHAT_SESSION_COLUMNS} FROM chat_sessions s LEFT JOIN papers p ON p.id = s.paper_id WHERE s.id = $1 AND s.user_id = $2`, [sessionId, userId])).rows[0]
  : null)

app.get('/api/chat/status', auth, (_req, res) => {
  res.json({ enabled: Boolean(chatProvider()) })
})

app.get('/api/chat/sessions', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT ${CHAT_SESSION_COLUMNS} FROM chat_sessions s LEFT JOIN papers p ON p.id = s.paper_id
     WHERE s.user_id = $1 ORDER BY s.updated_at DESC LIMIT 100`,
    [req.userId],
  )
  res.json(rows)
})

app.post('/api/chat/sessions', auth, writeLimiter, async (req, res) => {
  let paperId = null
  if (req.body?.paperId != null) {
    if (!isPgBigId(String(req.body.paperId))) return res.status(400).json({ error: 'paperId must be a valid paper ID.' })
    const { rows } = await pool.query('SELECT id, user_id, status FROM papers WHERE id = $1', [req.body.paperId])
    if (!canAccessPaperForChat({ paper: rows[0], userId: req.userId, userRole: req.userRole })) return res.status(404).json({ error: 'Paper not found' })
    paperId = rows[0].id
    indexPaper(pool, paperId).catch((err) => log('error', 'paper_index_failed', { paperId, message: err.message }))
  }
  const { rows } = await pool.query('INSERT INTO chat_sessions (user_id, paper_id) VALUES ($1, $2) RETURNING id', [req.userId, paperId])
  res.status(201).json(await ownSession(rows[0].id, req.userId))
})

app.get('/api/chat/sessions/:id', auth, async (req, res) => {
  const session = await ownSession(req.params.id, req.userId)
  if (!session) return res.status(404).json({ error: 'Chat not found' })
  const { rows } = await pool.query(
    'SELECT id, role, content, sources, created_at FROM chat_messages WHERE session_id = $1 ORDER BY created_at, id LIMIT 500',
    [session.id],
  )
  res.json({ ...session, messages: rows })
})

app.patch('/api/chat/sessions/:id', auth, writeLimiter, async (req, res) => {
  if (!await ownSession(req.params.id, req.userId)) return res.status(404).json({ error: 'Chat not found' })
  const title = normalizeChatTitle(req.body?.title, 'New chat')
  await pool.query('UPDATE chat_sessions SET title = $2, updated_at = now() WHERE id = $1', [req.params.id, title])
  res.json(await ownSession(req.params.id, req.userId))
})

app.delete('/api/chat/sessions/:id', auth, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Chat not found' })
  const { rowCount } = await pool.query('DELETE FROM chat_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.userId])
  if (!rowCount) return res.status(404).json({ error: 'Chat not found' })
  res.status(204).end()
})

app.post('/api/chat/sessions/:id/messages', auth, chatLimiter, async (req, res) => {
  const session = await ownSession(req.params.id, req.userId)
  if (!session) return res.status(404).json({ error: 'Chat not found' })
  let question
  try { question = parseChatQuestion(req.body?.question) } catch (err) { return res.status(err.status || 400).json({ error: err.message }) }

  // Save the question first, so a failed answer can be retried without asking twice.
  let userMessageId = isUuid(req.body?.retryMessageId) ? req.body.retryMessageId : null
  if (userMessageId) {
    const retry = await pool.query("SELECT id FROM chat_messages WHERE id = $1 AND session_id = $2 AND role = 'user'", [userMessageId, session.id])
    if (!retry.rows[0]) userMessageId = null
  }
  if (!userMessageId) {
    userMessageId = (await pool.query("INSERT INTO chat_messages (session_id, role, content) VALUES ($1, 'user', $2) RETURNING id", [session.id, question])).rows[0].id
  }
  try {
    const history = (await pool.query(
      `SELECT role, content FROM (
         SELECT role, content, created_at, id FROM chat_messages WHERE session_id = $1 AND id <> $2 ORDER BY created_at DESC, id DESC LIMIT 8
       ) recent ORDER BY created_at, id`,
      [session.id, userMessageId],
    )).rows
    await indexPendingPapers(pool, 5).catch(() => 0)
    const searchText = history.length
      ? await completeChat(buildStandaloneQueryMessages({ history, question, paperTitle: session.paper_title }), { maxTokens: 120 }).catch(() => question)
      : question
    const excerpts = await searchExcerpts(pool, { query: `${searchText} ${question}`, paperId: session.paper_id })
    const answer = session.paper_id
      ? await completeChat(buildPaperAnswerMessages({ question, paperTitle: session.paper_title, excerpts: excerpts.map((e) => e.content) }))
      : await completeChat(buildSessionAnswerMessages({ history, question, excerpts: excerpts.map((e) => ({ title: e.title, paperId: e.paper_id, content: e.content })) }))
    const sources = [...new Map(excerpts.map((e) => [String(e.paper_id), { paperId: Number(e.paper_id), title: e.title }])).values()]
    const saved = (await pool.query(
      "INSERT INTO chat_messages (session_id, role, content, sources) VALUES ($1, 'assistant', $2, $3::jsonb) RETURNING id, role, content, sources, created_at",
      [session.id, answer || 'I could not find an answer in the available papers.', JSON.stringify(sources)],
    )).rows[0]
    const title = session.title === 'New chat' ? normalizeChatTitle(question, question) : session.title
    await pool.query('UPDATE chat_sessions SET title = $2, updated_at = now() WHERE id = $1', [session.id, title])
    res.status(201).json({ ...saved, userMessageId, session: await ownSession(session.id, req.userId) })
  } catch (err) {
    log('error', 'paper_chat_failed', { message: err.message })
    res.status(err.status && err.status < 600 ? err.status : 502).json({ error: err.message || 'The AI could not answer right now.', userMessageId })
  }
})

// Index newly published papers in the background (at start-up and hourly).
setTimeout(() => indexPendingPapers(pool, 50).catch((err) => log('error', 'paper_index_failed', { message: err.message })), 5000).unref()

const refingerprint = (paperId, pdf) => watchInBackground(
  extractPdfText(pdf).catch(() => '').then((text) => saveFingerprint(pool, paperId, text)),
  'paper_fingerprint_failed',
)

async function fingerprintPapers(limit) {
  let done = 0
  while (done < limit) {
    const { rows } = await pool.query(
      'SELECT p.id, p.pdf_data FROM papers p WHERE NOT EXISTS (SELECT 1 FROM paper_fingerprints f WHERE f.paper_id = p.id) ORDER BY p.id LIMIT 1',
    )
    if (!rows[0]) break
    const text = await extractPdfText(rows[0].pdf_data).catch(() => '')
    await saveFingerprint(pool, rows[0].id, text)
    done += 1
  }
  if (done) log('info', 'paper_fingerprints_backfilled', { count: done })
}
setTimeout(() => fingerprintPapers(200).catch((err) => log('error', 'paper_fingerprint_failed', { message: err.message })), 8000).unref()
setInterval(() => fingerprintPapers(200).catch(() => {}), 60 * 60 * 1000).unref()
setInterval(() => indexPendingPapers(pool, 50).catch(() => {}), 60 * 60 * 1000).unref()

app.get('/api/users/suggestions', auth, async (req, res) => {
  const { rows } = await pool.query(
    `WITH me AS (SELECT COALESCE(research_interests, '{}') AS interests FROM user_profiles WHERE user_id = $1)
     SELECT u.id, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
       COALESCE(up.institution, '') AS institution,
       (SELECT count(*)::int FROM unnest(COALESCE(up.research_interests, '{}')) AS theirs(value)
         WHERE lower(theirs.value) IN (SELECT lower(mine.value) FROM me, unnest(me.interests) AS mine(value))) AS shared_interests,
       (SELECT count(*)::int FROM follows f WHERE f.followee_id = u.id) AS follower_count
     FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE u.id <> $1 AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followee_id = u.id)
     ORDER BY shared_interests DESC, follower_count DESC, u.created_at DESC
     LIMIT 5`,
    [req.userId]
  )
  res.json(rows)
})

app.put('/api/users/:id/follow', auth, writeLimiter, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  if (typeof req.body?.following !== 'boolean') return res.status(400).json({ error: 'following must be true or false' })
  if (String(req.params.id) === String(req.userId)) return res.status(400).json({ error: 'You cannot follow yourself' })
  const target = await pool.query('SELECT 1 FROM users WHERE id = $1', [req.params.id])
  if (!target.rows[0]) return res.status(404).json({ error: 'User not found' })
  if (req.body.following) {
    await pool.query(`WITH inserted AS (
        INSERT INTO follows (follower_id, followee_id) VALUES ($2, $1) ON CONFLICT DO NOTHING RETURNING follower_id, followee_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT inserted.followee_id, inserted.follower_id, 'follow', 'user', inserted.follower_id, actor.name || ' started following you'
        FROM inserted JOIN users actor ON actor.id = inserted.follower_id RETURNING id
      ) SELECT 1 FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM follows WHERE follower_id = $2 AND followee_id = $1', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM follows WHERE followee_id = $1) AS follower_count,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = $2 AND followee_id = $1) AS followed_by_me`,
    [req.params.id, req.userId]
  )
  res.json(rows[0])
})

for (const [path, joinColumn, matchColumn] of [['followers', 'follower_id', 'followee_id'], ['following', 'followee_id', 'follower_id']]) {
  app.get(`/api/users/:id/${path}`, optionalAuth, async (req, res) => {
    if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
    const { rows } = await pool.query(
      `SELECT u.id, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url, COALESCE(up.institution, '') AS institution,
         EXISTS (SELECT 1 FROM follows mine WHERE mine.follower_id = $2 AND mine.followee_id = u.id) AS followed_by_me
       FROM follows f JOIN users u ON u.id = f.${joinColumn} LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE f.${matchColumn} = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL) ORDER BY f.created_at DESC LIMIT 100`,
      [req.params.id, req.userId ?? null]
    )
    res.json(rows)
  })
}

const PROFILE_THEMES = ['navy', 'green', 'purple', 'maroon', 'charcoal']

app.put('/api/me/profile-theme', auth, async (req, res) => {
  const theme = req.body?.theme
  if (!PROFILE_THEMES.includes(theme)) return res.status(400).json({ error: 'Choose one of the available themes' })
  await pool.query(`INSERT INTO user_profiles (user_id, profile_theme) VALUES ($1, $2)
    ON CONFLICT (user_id) DO UPDATE SET profile_theme = EXCLUDED.profile_theme, updated_at = now()`, [req.userId, theme])
  res.json({ profile_theme: theme })
})

app.put('/api/me/customization', auth, async (req, res) => {
  const body = req.body ?? {}
  let uiColors = null
  let profileCard = null
  try {
    if ('ui_colors' in body) uiColors = validateUiColors(body.ui_colors)
    if ('profile_card' in body) profileCard = validateProfileCard(body.profile_card)
  } catch (err) {
    if (err.field) return res.status(400).json({ error: err.message, field: err.field })
    throw err
  }
  if (!uiColors && !profileCard) return res.status(400).json({ error: 'Nothing to save' })
  const { rows } = await pool.query(
    `INSERT INTO user_profiles (user_id, ui_colors, profile_card) VALUES ($1, COALESCE($2::jsonb, '{}'::jsonb), COALESCE($3::jsonb, '{}'::jsonb))
     ON CONFLICT (user_id) DO UPDATE SET
       ui_colors = COALESCE($2::jsonb, user_profiles.ui_colors),
       profile_card = COALESCE($3::jsonb, user_profiles.profile_card),
       updated_at = now()
     RETURNING ui_colors, profile_card`,
    [req.userId, uiColors && JSON.stringify(uiColors), profileCard && JSON.stringify(profileCard)]
  )
  res.json(rows[0])
})

app.get('/api/users/:id/posts', optionalAuth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  const before = isPgId(req.query.before) ? req.query.before : null
  const limit = 20
  const { rows } = await pool.query(
    `SELECT p.id, p.user_id, p.body, p.image_id, p.created_at, p.updated_at,
      (SELECT count(*)::int FROM likes l WHERE l.post_id = p.id) AS like_count, (SELECT count(*)::int FROM post_views pv WHERE pv.post_id = p.id) AS view_count,
      EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2) AS liked_by_me,
      (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.user_id = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)
       AND ($3::bigint IS NULL OR (p.created_at, p.id) < (SELECT b.created_at, b.id FROM posts b WHERE b.id = $3 AND b.user_id = $1))
     ORDER BY p.created_at DESC, p.id DESC LIMIT $4`,
    [req.params.id, req.userId ?? null, before, limit + 1]
  )
  res.json({ items: rows.slice(0, limit), hasMore: rows.length > limit })
})

app.get('/api/users/:id', optionalAuth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  const { rows } = await pool.query(
    `SELECT u.id, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role, u.created_at, u.profile_image_id,
      COALESCE(up.institution, '') AS institution, COALESCE(up.department, '') AS department,
      COALESCE(up.research_interests, '{}') AS research_interests, COALESCE(up.bio, '') AS bio,
      COALESCE(up.skills, '{}') AS skills, COALESCE(up.links, '[]'::jsonb) AS links, COALESCE(up.profile_theme, 'navy') AS profile_theme,
      COALESCE(up.profile_card, '{}'::jsonb) AS profile_card,
      (SELECT count(*)::int FROM posts WHERE user_id = u.id) AS post_count,
      (SELECT count(*)::int FROM papers p WHERE (p.user_id = u.id OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', u.id))) AND p.status = 'published') AS paper_count,
      (SELECT count(*)::int FROM follows WHERE followee_id = u.id) AS follower_count,
      (SELECT count(*)::int FROM follows WHERE follower_id = u.id) AS following_count,
      EXISTS (SELECT 1 FROM follows WHERE follower_id = $2 AND followee_id = u.id) AS followed_by_me
     FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE u.id = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)`,
    [req.params.id, req.userId ?? null]
  )
  if (!rows[0]) return res.status(404).json({ error: 'User not found' })
  const user = rows[0]
  const pinnedPostId = isPgId(req.query.post) ? req.query.post : null
  const [posts, papers, activity, xp, recent] = await Promise.all([pool.query(
    `SELECT p.id, p.user_id, p.body, p.image_id, p.created_at, p.updated_at,
      (SELECT count(*)::int FROM likes l WHERE l.post_id = p.id) AS like_count, (SELECT count(*)::int FROM post_views pv WHERE pv.post_id = p.id) AS view_count,
      EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2) AS liked_by_me,
      (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM posts p WHERE p.user_id = $1 AND (
       $3::integer IS NULL OR p.id = $3 OR p.id IN (
         SELECT recent.id FROM posts recent WHERE recent.user_id = $1
         ORDER BY recent.created_at DESC, recent.id DESC LIMIT 20
       )
     )
     ORDER BY CASE WHEN p.id = $3 THEN 0 ELSE 1 END, p.created_at DESC, p.id DESC LIMIT 20`,
    [user.id, req.userId ?? null, pinnedPostId]
  ), pool.query(
    `SELECT p.id, p.title, p.domain, p.tags, COALESCE(p.published_at, p.created_at) AS published_at,
       (SELECT count(*)::int FROM paper_likes pl WHERE pl.paper_id = p.id) AS like_count, (SELECT count(*)::int FROM paper_views pw WHERE pw.paper_id = p.id) AS view_count,
       (SELECT count(*)::int FROM paper_comments pc WHERE pc.paper_id = p.id) AS comment_count
       , p.user_id <> $1 AS coauthored
     FROM papers p WHERE (p.user_id = $1 OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))) AND p.status = 'published'
     ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id DESC LIMIT 20`,
    [user.id]
  ), pool.query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS count FROM (
       SELECT (created_at AT TIME ZONE 'UTC')::date AS day FROM posts WHERE user_id = $1 AND created_at > now() - interval '18 weeks'
       UNION ALL
       SELECT (COALESCE(published_at, created_at) AT TIME ZONE 'UTC')::date FROM papers
        WHERE (user_id = $1 OR authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))) AND status = 'published'
          AND COALESCE(published_at, created_at) > now() - interval '18 weeks'
     ) entries GROUP BY day`,
    [user.id]
  ),
    pool.query(
      `SELECT (SELECT count(*)::int * 3 FROM posts WHERE user_id = $1)
         + (SELECT count(*)::int FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = $1 AND l.user_id <> $1)
         + (SELECT count(*)::int FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.user_id = $1 AND p.user_id <> $1)
         + (SELECT count(*)::int * 5 FROM papers WHERE user_id = $1 AND status = 'published') AS xp`,
      [user.id]
    ),
    pool.query(
      `SELECT * FROM (
         SELECT 'post' AS kind, p.id::text AS ref, left(p.body, 80) AS label, p.created_at AS at FROM posts p WHERE p.user_id = $1
         UNION ALL
         SELECT 'paper', p.id::text, p.title, COALESCE(p.published_at, p.created_at) FROM papers p
          WHERE (p.user_id = $1 OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))) AND p.status = 'published'
         UNION ALL
         SELECT 'follow', u.id::text, u.name, f.created_at FROM follows f JOIN users u ON u.id = f.followee_id
          WHERE f.follower_id = $1 AND u.blocked_at IS NULL
         UNION ALL
         SELECT 'comment', p.id::text, pu.name, c.created_at FROM comments c JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id
          WHERE c.user_id = $1 AND p.user_id <> $1 AND pu.blocked_at IS NULL
       ) events ORDER BY at DESC LIMIT 20`,
      [user.id]
    ),
  ])
  const { profile_image_id, ...publicProfile } = user
  res.json({
    ...publicProfile,
    avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null,
    posts: posts.rows,
    papers: papers.rows,
    activity: Object.fromEntries(activity.rows.map((row) => [row.day, row.count])),
    xp: xp.rows[0].xp,
    recent_activity: recent.rows,
  })
})

app.put('/api/auth/me/photo', auth, writeLimiter, upload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a photo to upload' })
  const mime = sniffImage(req.file.buffer)
  if (!mime) return res.status(400).json({ error: 'Photo must be a JPEG, PNG, GIF or WebP image' })

  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true
    const { rows: users } = await client.query(
      'SELECT profile_image_id FROM users WHERE id = $1 FOR UPDATE',
      [req.userId]
    )
    if (!users[0]) {
      await client.query('ROLLBACK')
      transactionStarted = false
      return res.status(401).json({ error: 'Please log in again' })
    }

    const previousImageId = users[0].profile_image_id
    const { rows: images } = await client.query(
      'INSERT INTO images (user_id, mime, data) VALUES ($1, $2, $3) RETURNING id',
      [req.userId, mime, req.file.buffer]
    )
    const imageId = images[0].id
    await client.query('UPDATE users SET profile_image_id = $1 WHERE id = $2', [imageId, req.userId])
    if (previousImageId) {
      await client.query(
        `DELETE FROM images WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM posts WHERE image_id = $1)
          AND NOT EXISTS (SELECT 1 FROM users WHERE profile_image_id = $1)`,
        [previousImageId]
      )
    }
    await client.query('COMMIT')
    transactionStarted = false
    res.json({ avatar_url: `/api/images/${imageId}` })
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.delete('/api/auth/me/photo', auth, writeLimiter, async (req, res) => {
  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true
    const { rows } = await client.query('SELECT profile_image_id FROM users WHERE id = $1 FOR UPDATE', [req.userId])
    const previousImageId = rows[0]?.profile_image_id
    await client.query('UPDATE users SET profile_image_id = NULL WHERE id = $1', [req.userId])
    if (previousImageId) {
      await client.query(
        `DELETE FROM images WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM posts WHERE image_id = $1)
          AND NOT EXISTS (SELECT 1 FROM users WHERE profile_image_id = $1)`,
        [previousImageId]
      )
    }
    await client.query('COMMIT')
    transactionStarted = false
    res.json({ avatar_url: null })
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

const POST_SELECT = `
  SELECT p.id, p.body, p.image_id, p.created_at, p.updated_at, p.user_id, u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role,
    CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
    (SELECT count(*)::int FROM likes l WHERE l.post_id = p.id) AS like_count, (SELECT count(*)::int FROM post_views pv WHERE pv.post_id = p.id) AS view_count,
    EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2) AS liked_by_me,
    (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
  FROM posts p JOIN users u ON u.id = p.user_id`

app.get('/api/events', auth, async (req, res) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1))
  const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20))
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : ''
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT e.id, e.title, e.description, e.kind, e.location, e.starts_at, e.ends_at,
        e.capacity, e.status, e.created_by, creator.name AS creator_name,
        (SELECT count(*)::int FROM event_registrations er WHERE er.event_id = e.id) AS registration_count,
        EXISTS (SELECT 1 FROM event_registrations mine WHERE mine.event_id = e.id AND mine.user_id = $3) AS registered,
        e.created_by = $3 AS is_organizer
      FROM events e JOIN users creator ON creator.id = e.created_by
      WHERE e.status = 'published' AND e.starts_at > now()
        AND ($1 = '' OR e.title ILIKE $2 OR e.description ILIKE $2 OR e.kind ILIKE $2 OR e.location ILIKE $2)
      ORDER BY e.starts_at, e.id LIMIT $4 OFFSET $5`, [q, pattern, req.userId, limit, (page - 1) * limit]),
    pool.query(`SELECT count(*)::int AS total FROM events e WHERE e.status = 'published' AND e.starts_at > now()
      AND ($1 = '' OR e.title ILIKE $2 OR e.description ILIKE $2 OR e.kind ILIKE $2 OR e.location ILIKE $2)`, [q, pattern]),
  ])
  res.json({ items: rows, page, limit, total: countResult.rows[0].total, hasMore: page * limit < countResult.rows[0].total })
})

app.post('/api/events', auth, requireEventOrganizer, writeLimiter, async (req, res) => {
  let event
  try { event = validateEvent(req.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const { rows } = await pool.query(`INSERT INTO events (title, description, kind, location, starts_at, ends_at, capacity, created_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, title, description, kind, location, starts_at, ends_at, capacity, status, created_by, created_at`,
  [event.title, event.description, event.kind, event.location, event.startsAt, event.endsAt, event.capacity, req.userId])
  res.status(201).json({ ...rows[0], registration_count: 0, registered: false, is_organizer: true })
})

app.get('/api/events/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Event not found' })
  const { rows } = await pool.query(`SELECT e.id, e.title, e.description, e.kind, e.location, e.starts_at, e.ends_at,
      e.capacity, e.status, e.created_by, e.created_at, e.updated_at, creator.name AS creator_name,
      (SELECT count(*)::int FROM event_registrations er WHERE er.event_id = e.id) AS registration_count,
      EXISTS (SELECT 1 FROM event_registrations mine WHERE mine.event_id = e.id AND mine.user_id = $2) AS registered,
      (e.created_by = $2 OR EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.role IN ('admin', 'moderator'))) AS can_manage
    FROM events e JOIN users creator ON creator.id = e.created_by WHERE e.id = $1`, [req.params.id, req.userId])
  if (!rows[0]) return res.status(404).json({ error: 'Event not found' })
  res.json(rows[0])
})

app.patch('/api/events/:id', auth, requireEventOrganizer, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Event not found' })
  let event
  try { event = validateEvent(req.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const { rows } = await pool.query(`WITH changed AS (
      UPDATE events e SET title = $3, description = $4, kind = $5, location = $6,
        starts_at = $7, ends_at = $8, capacity = $9, updated_at = now()
      WHERE e.id = $1 AND (e.created_by = $2 OR EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.role IN ('admin', 'moderator')))
        AND ($9::integer IS NULL OR $9::integer >= (SELECT count(*) FROM event_registrations er WHERE er.event_id = e.id))
      RETURNING e.id, e.title, e.description, e.kind, e.location, e.starts_at, e.ends_at, e.capacity, e.status, e.updated_at
    ), logged AS (
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      SELECT $2, 'event.updated', 'event', id::text, jsonb_build_object('title', title) FROM changed RETURNING id
    ) SELECT * FROM changed`,
  [req.params.id, req.userId, event.title, event.description, event.kind, event.location, event.startsAt, event.endsAt, event.capacity])
  if (!rows[0]) {
    const exists = await pool.query(`SELECT e.created_by, (SELECT count(*)::int FROM event_registrations er WHERE er.event_id = e.id) AS registrations
      FROM events e WHERE e.id = $1`, [req.params.id])
    if (!exists.rowCount) return res.status(404).json({ error: 'Event not found' })
    if (exists.rows[0].created_by !== Number(req.userId) && !['admin', 'moderator'].includes(req.userRole)) {
      return res.status(403).json({ error: 'Event organizer access required' })
    }
    return res.status(409).json({ error: 'Capacity cannot be lower than the number of existing registrations' })
  }
  res.json(rows[0])
})

app.patch('/api/events/:id/cancel', auth, requireEventOrganizer, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Event not found' })
  const { rows } = await pool.query(`WITH changed AS (
      UPDATE events e SET status = 'cancelled', updated_at = now()
      WHERE e.id = $1 AND (e.created_by = $2 OR EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.role IN ('admin', 'moderator')))
      RETURNING e.id
    ), logged AS (
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      SELECT $2, 'event.cancelled', 'event', id::text, '{}'::jsonb FROM changed RETURNING id
    ) SELECT id, 'cancelled'::text AS status FROM changed`, [req.params.id, req.userId])
  if (!rows[0]) {
    const exists = await pool.query('SELECT 1 FROM events WHERE id = $1', [req.params.id])
    return res.status(exists.rowCount ? 403 : 404).json({ error: exists.rowCount ? 'Event organizer access required' : 'Event not found' })
  }
  res.json(rows[0])
})

app.put('/api/events/:id/registration', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Event not found' })
  if (typeof req.body?.registered !== 'boolean') return res.status(400).json({ error: 'registered must be a boolean' })
  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true
    const { rows: eventRows } = await client.query('SELECT id, capacity, status, starts_at FROM events WHERE id = $1 FOR UPDATE', [req.params.id])
    const event = eventRows[0]
    if (!event) {
      await client.query('ROLLBACK'); transactionStarted = false
      return res.status(404).json({ error: 'Event not found' })
    }
    if (!req.body.registered) {
      await client.query('DELETE FROM event_registrations WHERE event_id = $1 AND user_id = $2', [req.params.id, req.userId])
      await client.query('COMMIT'); transactionStarted = false
      return res.json({ registered: false })
    }
    if (event.status !== 'published' || new Date(event.starts_at).getTime() <= Date.now()) {
      await client.query('ROLLBACK'); transactionStarted = false
      return res.status(409).json({ error: 'Registration is closed for this event' })
    }
    const existing = await client.query('SELECT 1 FROM event_registrations WHERE event_id = $1 AND user_id = $2', [req.params.id, req.userId])
    if (!existing.rowCount && event.capacity !== null) {
      const count = await client.query('SELECT count(*)::int AS total FROM event_registrations WHERE event_id = $1', [req.params.id])
      if (count.rows[0].total >= event.capacity) {
        await client.query('ROLLBACK'); transactionStarted = false
        return res.status(409).json({ error: 'This event has reached capacity' })
      }
    }
    await client.query('INSERT INTO event_registrations (event_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.id, req.userId])
    await client.query('COMMIT'); transactionStarted = false
    res.json({ registered: true })
  } catch (err) {
    if (transactionStarted) await client.query('ROLLBACK')
    throw err
  } finally { client.release() }
})

app.get('/api/messages/conversations', auth, async (req, res) => {
  const { rows } = await pool.query(`SELECT c.id, other.id AS other_user_id, other.name,
      CASE WHEN other.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || other.profile_image_id::text END AS avatar_url,
      latest.body AS last_message, latest.created_at AS last_message_at,
      (SELECT count(*)::int FROM messages unread WHERE unread.conversation_id = c.id
        AND unread.sender_id <> $1 AND unread.created_at > mine.last_read_at) AS unread_count
    FROM conversation_members mine JOIN conversations c ON c.id = mine.conversation_id
    JOIN users other ON other.id = CASE WHEN c.user_one = $1 THEN c.user_two ELSE c.user_one END
    LEFT JOIN LATERAL (SELECT body, created_at FROM messages m WHERE m.conversation_id = c.id
      ORDER BY m.created_at DESC, m.id DESC LIMIT 1) latest ON true
    WHERE mine.user_id = $1 ORDER BY latest.created_at DESC NULLS LAST, c.created_at DESC`, [req.userId])
  res.json(rows)
})

app.post('/api/messages/conversations', auth, writeLimiter, async (req, res) => {
  let otherUserId
  try { otherUserId = validateRecipientId(req.body?.userId, req.userId) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const target = await client.query('SELECT id FROM users WHERE id = $1', [otherUserId])
    if (!target.rows[0]) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'User not found' })
    }
    const userOne = Math.min(Number(req.userId), Number(otherUserId))
    const userTwo = Math.max(Number(req.userId), Number(otherUserId))
    const existing = await client.query('SELECT 1 FROM conversations WHERE user_one = $1 AND user_two = $2', [userOne, userTwo])
    const blocked = existing.rows[0] ? null : await messageBlockedReason(client, req.userId, otherUserId)
    if (blocked) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: blocked })
    }
    const conversation = await client.query(`INSERT INTO conversations (user_one, user_two) VALUES ($1, $2)
      ON CONFLICT (user_one, user_two) DO UPDATE SET user_one = EXCLUDED.user_one RETURNING id`, [userOne, userTwo])
    await client.query(`INSERT INTO conversation_members (conversation_id, user_id)
      VALUES ($1, $2), ($1, $3) ON CONFLICT (conversation_id, user_id) DO NOTHING`,
    [conversation.rows[0].id, userOne, userTwo])
    await client.query('COMMIT')
    res.status(201).json({ id: conversation.rows[0].id, other_user_id: otherUserId })
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally { client.release() }
})

app.get('/api/messages/conversations/:id/messages', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Conversation not found' })
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1))
  const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50))
  const member = await pool.query(`UPDATE conversation_members SET last_read_at = now()
    WHERE conversation_id = $1 AND user_id = $2 RETURNING conversation_id`, [req.params.id, req.userId])
  if (!member.rowCount) return res.status(404).json({ error: 'Conversation not found' })
  await pool.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND kind = 'message'
    AND entity_id = $2 AND read_at IS NULL`, [req.userId, req.params.id])
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT recent.id, recent.conversation_id, recent.sender_id, recent.body, recent.created_at,
        u.name AS sender_name FROM (
          SELECT id, conversation_id, sender_id, body, created_at FROM messages
          WHERE conversation_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3
        ) recent JOIN users u ON u.id = recent.sender_id ORDER BY recent.created_at ASC, recent.id ASC`,
    [req.params.id, limit, (page - 1) * limit]),
    pool.query('SELECT count(*)::int AS total FROM messages WHERE conversation_id = $1', [req.params.id]),
  ])
  res.json({ items: rows, page, limit, total: countResult.rows[0].total, hasMore: page * limit < countResult.rows[0].total })
})

app.post('/api/messages/conversations/:id/messages', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Conversation not found' })
  let body
  try { body = validateMessageBody(req.body?.body) } catch (err) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  const recipient = await pool.query(`SELECT other.user_id FROM conversation_members other
    WHERE other.conversation_id = $1 AND other.user_id <> $2
      AND EXISTS (SELECT 1 FROM conversation_members me WHERE me.conversation_id = $1 AND me.user_id = $2)`, [req.params.id, req.userId])
  const blocked = recipient.rows[0] && await messageBlockedReason(pool, req.userId, recipient.rows[0].user_id)
  if (blocked) return res.status(403).json({ error: blocked })
  const { rows } = await pool.query(`WITH inserted AS (
      INSERT INTO messages (conversation_id, sender_id, body)
      SELECT cm.conversation_id, cm.user_id, $3 FROM conversation_members cm
      WHERE cm.conversation_id = $1 AND cm.user_id = $2
        AND EXISTS (SELECT 1 FROM conversation_members recipient WHERE recipient.conversation_id = cm.conversation_id AND recipient.user_id <> $2)
      RETURNING id, conversation_id, sender_id, body, created_at
    ), notified AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT recipient.user_id, inserted.sender_id, 'message', 'conversation', inserted.conversation_id,
        actor.name || ' sent you a message'
      FROM inserted JOIN users actor ON actor.id = inserted.sender_id
      JOIN conversation_members recipient ON recipient.conversation_id = inserted.conversation_id
        AND recipient.user_id <> inserted.sender_id RETURNING id
    ) SELECT inserted.*, u.name AS sender_name FROM inserted JOIN users u ON u.id = inserted.sender_id`,
  [req.params.id, req.userId, body])
  if (!rows[0]) return res.status(404).json({ error: 'Conversation not found' })
  res.status(201).json(rows[0])
})

app.get('/api/notifications/unread-count', auth, async (req, res) => {
  const muted = await mutedKindsFor(pool, req.userId)
  const { rows } = await pool.query(`SELECT
    (SELECT count(*)::int FROM notifications WHERE user_id = $1 AND read_at IS NULL AND NOT (kind = ANY($2::text[]))) AS notifications,
    (SELECT count(*)::int FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
      WHERE m.sender_id <> $1 AND m.created_at > cm.last_read_at) AS messages`, [req.userId, muted])
  res.json(rows[0])
})

const NOTIFICATION_FILTERS = {
  research: ['paper_review', 'review_request', 'coauthor', 'paper_like', 'paper_comment', 'doc_invite', 'doc_joined'],
  safety: ['post_removed', 'report_update', 'content_warning', 'account_suspended', 'account_restored', 'moderation_alert'],
}

app.get('/api/notifications', auth, async (req, res) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1))
  const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 30))
  const filter = String(req.query.filter ?? 'all')
  const muted = await mutedKindsFor(pool, req.userId)
  const only = NOTIFICATION_FILTERS[filter] ?? null
  const unreadOnly = filter === 'unread'
  const where = `n.user_id = $1 AND NOT (n.kind = ANY($2::text[]))
    AND ($3::text[] IS NULL OR n.kind = ANY($3::text[]))
    AND (NOT $4::boolean OR n.read_at IS NULL)`
  const params = [req.userId, muted, only, unreadOnly]
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT n.id, n.kind, n.entity_type, n.entity_id, n.text, n.created_at, n.read_at,
        actor.id AS actor_id, actor.name AS actor_name,
        CASE WHEN actor.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || actor.profile_image_id::text END AS actor_avatar_url
      FROM notifications n LEFT JOIN users actor ON actor.id = n.actor_id
      WHERE ${where} ORDER BY n.created_at DESC, n.id DESC LIMIT $5 OFFSET $6`,
    [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT count(*)::int AS total FROM notifications n WHERE ${where}`, params),
  ])
  res.json({ items: rows, page, limit, total: countResult.rows[0].total, hasMore: page * limit < countResult.rows[0].total })
})

app.put('/api/notifications/:id/read', auth, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Notification not found' })
  const { rows } = await pool.query(`UPDATE notifications SET read_at = COALESCE(read_at, now())
    WHERE id = $1 AND user_id = $2 RETURNING id, read_at`, [req.params.id, req.userId])
  if (!rows[0]) return res.status(404).json({ error: 'Notification not found' })
  res.json(rows[0])
})

app.put('/api/notifications/read-all', auth, async (req, res) => {
  const { rowCount } = await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.userId])
  res.json({ updated: rowCount })
})

app.get('/api/posts', optionalAuth, async (req, res) => {
  const page = Math.max(1, Math.min(50000, Number.parseInt(req.query.page, 10) || 1))
  const limit = 20
  const offset = (page - 1) * limit
  const followingOnly = req.query.scope === 'following'

  if (followingOnly && !req.userId) {
  return res.status(401).json({ error: 'Please log in to view following posts' })
}
  const { rows } = await pool.query(`
    WITH visible AS (
      SELECT $3::integer AS user_id
      UNION ALL SELECT followee_id FROM follows WHERE follower_id = $3 AND $4::boolean
    )
    SELECT * FROM (
      SELECT 'post'::text AS type, p.id::text AS id, p.body, p.image_id::text AS image_id,
        p.created_at, p.updated_at, p.user_id, u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role,
        CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
        (SELECT count(*)::int FROM likes l WHERE l.post_id = p.id) AS like_count, (SELECT count(*)::int FROM post_views pv WHERE pv.post_id = p.id) AS view_count,
        EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $3) AS liked_by_me,
        (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count,
        false AS saved_by_me,
        (SELECT si.id FROM saved_items si WHERE si.user_id = $3 AND si.post_id = p.id ORDER BY si.created_at DESC LIMIT 1) AS saved_item_id,
        (SELECT si.folder_id FROM saved_items si WHERE si.user_id = $3 AND si.post_id = p.id ORDER BY si.created_at DESC LIMIT 1) AS saved_folder_id,
        NULL::text AS title, NULL::text AS abstract, NULL::jsonb AS authors,
        NULL::text AS domain, NULL::text[] AS tags, NULL::text AS doi, NULL::text AS publication_date,
        NULL::text AS pdf_filename, NULL::int AS pdf_size
      FROM posts p JOIN users u ON u.id = p.user_id
      WHERE (NOT $4::boolean OR p.user_id IN (SELECT user_id FROM visible))
        AND ($3::integer IS NOT NULL OR u.blocked_at IS NULL)
      UNION ALL
      SELECT 'paper'::text AS type, rp.id::text AS id, NULL::text AS body, NULL::text AS image_id,
        COALESCE(rp.published_at, rp.created_at) AS created_at, rp.updated_at, rp.user_id, u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role,
        CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
        (SELECT count(*)::int FROM paper_likes pl WHERE pl.paper_id = rp.id) AS like_count, (SELECT count(*)::int FROM paper_views pw WHERE pw.paper_id = rp.id) AS view_count,
        EXISTS (SELECT 1 FROM paper_likes pl WHERE pl.paper_id = rp.id AND pl.user_id = $3) AS liked_by_me,
        (SELECT count(*)::int FROM paper_comments pc WHERE pc.paper_id = rp.id) AS comment_count,
        EXISTS (SELECT 1 FROM paper_saves ps WHERE ps.paper_id = rp.id AND ps.user_id = $3) AS saved_by_me,
        (SELECT si.id FROM saved_items si WHERE si.user_id = $3 AND si.paper_id = rp.id ORDER BY si.created_at DESC LIMIT 1) AS saved_item_id,
        (SELECT si.folder_id FROM saved_items si WHERE si.user_id = $3 AND si.paper_id = rp.id ORDER BY si.created_at DESC LIMIT 1) AS saved_folder_id,
        rp.title, rp.abstract, rp.authors, rp.domain, rp.tags, rp.doi, rp.publication_date::text AS publication_date,
        rp.pdf_filename, rp.pdf_size
      FROM papers rp JOIN users u ON u.id = rp.user_id
      WHERE rp.status = 'published' AND (NOT $4::boolean OR rp.user_id IN (SELECT user_id FROM visible))
        AND ($3::integer IS NOT NULL OR u.blocked_at IS NULL)
    ) feed ORDER BY created_at DESC, type ASC, id::bigint DESC LIMIT $1 OFFSET $2`,
  [limit + 1, offset, req.userId, followingOnly])
  const hasMore = rows.length > limit
  res.json({ items: rows.slice(0, limit), page, hasMore })
})
app.get('/api/posts/search', optionalAuth, async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 200)
  if (!q) return res.json([])
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const { rows } = await pool.query(
    `SELECT p.id, p.body, p.image_id, p.created_at, p.updated_at, p.user_id,
      u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role,
      CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
      (SELECT count(*)::int FROM likes l WHERE l.post_id = p.id) AS like_count, (SELECT count(*)::int FROM post_views pv WHERE pv.post_id = p.id) AS view_count,
      EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2) AS liked_by_me,
      (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE (p.body ILIKE $1 OR u.name ILIKE $1)
       AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)
     ORDER BY p.created_at DESC, p.id DESC LIMIT 50`,
    [pattern, req.userId]
  )
  res.json(rows)
})

// One post, for shared links (/post/:id). Public like the feed; guests do not see posts of suspended accounts.
app.get('/api/posts/:id', optionalAuth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  const { rows } = await pool.query(
    `${POST_SELECT} WHERE p.id = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)`,
    [req.params.id, req.userId ?? null]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Post not found' })
  res.json(rows[0])
})

app.get('/api/papers/search', optionalAuth, async (req, res) => {
  const query = buildPaperDiscovery(req.query)
  const [{ rows: items }, { rows: counts }] = await Promise.all([
    pool.query(query.searchSql, query.values),
    pool.query(query.countSql, query.countValues),
  ])
  const total = counts[0].total
  res.json({ items, page: query.page, limit: query.limit, total, hasMore: query.page * query.limit < total })
})

app.get('/api/analytics', optionalAuth, async (req, res, next) => {
  let filters
  try {
    filters = parseAnalyticsFilters(req.query)
  } catch (err) {
    return res.status(400).json({ error: err.message })
  }

  try {
    res.json(await loadResearchAnalytics(pool, filters))
  } catch (err) {
    next(err)
  }
})

app.get('/api/papers/categories', optionalAuth, async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT domain FROM papers WHERE status = 'published' GROUP BY domain ORDER BY lower(domain), domain`
  )
  res.json(rows.map(({ domain }) => domain))
})

// Paper of the Day (PR #23): each day one published paper is featured, picked by the most likes and saves
// in the last 7 days among papers not featured before. An advisory lock stops two requests picking two papers.
const FEATURED_COLUMNS = `p.id, p.title, p.abstract, p.authors, p.domain, p.tags, p.doi, p.created_at, p.published_at,
  history.featured_date, submitter.name AS submitter_name,
  (SELECT count(*)::int FROM paper_likes l WHERE l.paper_id = p.id) AS like_count,
  (SELECT count(*)::int FROM paper_saves s WHERE s.paper_id = p.id) AS save_count`

async function getDailyFeaturedPaper(userId) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT pg_advisory_xact_lock(hashtext('snarp-paper-of-the-day'))")
    const featured = await client.query('SELECT paper_id FROM paper_of_the_day WHERE featured_date = CURRENT_DATE')
    if (!featured.rows[0]) {
      const candidate = await client.query(
        `SELECT p.id FROM papers p
         WHERE p.status = 'published'
           AND NOT EXISTS (SELECT 1 FROM paper_of_the_day history WHERE history.paper_id = p.id)
         ORDER BY
           (SELECT count(*) FROM paper_likes l WHERE l.paper_id = p.id AND l.created_at >= now() - interval '7 days') +
           (SELECT count(*) FROM paper_saves s WHERE s.paper_id = p.id AND s.created_at >= now() - interval '7 days') DESC,
           COALESCE(p.published_at, p.created_at) DESC, p.id ASC
         LIMIT 1`,
      )
      if (candidate.rows[0]) {
        await client.query('INSERT INTO paper_of_the_day (paper_id, featured_date) VALUES ($1, CURRENT_DATE) ON CONFLICT DO NOTHING', [candidate.rows[0].id])
      }
    }
    const { rows } = await client.query(
      `SELECT ${FEATURED_COLUMNS},
         EXISTS (SELECT 1 FROM paper_likes l WHERE l.paper_id = p.id AND l.user_id = $1) AS liked_by_me,
         EXISTS (SELECT 1 FROM paper_saves s WHERE s.paper_id = p.id AND s.user_id = $1) AS saved_by_me
       FROM paper_of_the_day history
       JOIN papers p ON p.id = history.paper_id
       JOIN users submitter ON submitter.id = p.user_id
       WHERE history.featured_date = CURRENT_DATE AND p.status = 'published'`,
      [userId],
    )
    await client.query('COMMIT')
    return rows[0] ?? null
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

app.get('/api/papers/featured', optionalAuth, async (req, res) => {
  res.json(await getDailyFeaturedPaper(req.userId ?? null))
})

app.get('/api/papers/past-picks', optionalAuth, async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT ${FEATURED_COLUMNS}
     FROM paper_of_the_day history
     JOIN papers p ON p.id = history.paper_id
     JOIN users submitter ON submitter.id = p.user_id
     WHERE history.featured_date < CURRENT_DATE AND p.status = 'published'
     ORDER BY history.featured_date DESC LIMIT 30`,
  )
  res.json(rows)
})

app.get('/api/papers/trending-tags', optionalAuth, async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT min(tag) AS tag, count(*)::int AS paper_count
     FROM papers p, unnest(p.tags) AS t(tag)
     WHERE p.status = 'published' AND COALESCE(p.published_at, p.created_at) > now() - interval '180 days'
     GROUP BY lower(tag) ORDER BY paper_count DESC, lower(tag) LIMIT 8`
  )
  res.json(rows)
})

const RECOMMEND_COLUMNS = `p.id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.user_id,
  p.reviewed_at, p.published_at, p.created_at, u.name AS submitter_name,
  (SELECT count(*)::int FROM paper_likes pl WHERE pl.paper_id = p.id) AS like_count, (SELECT count(*)::int FROM paper_views pw WHERE pw.paper_id = p.id) AS view_count,
  (SELECT count(*)::int FROM paper_saves ps WHERE ps.paper_id = p.id) AS save_count`

const loadCandidates = async () => (await pool.query(
  `SELECT ${RECOMMEND_COLUMNS} FROM papers p JOIN users u ON u.id = p.user_id
   WHERE p.status = 'published' ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT 500`
)).rows

async function loadInterestProfile(userId) {
  const [{ rows: profiles }, { rows: engaged }, { rows: follows }] = await Promise.all([
    pool.query('SELECT research_interests FROM user_profiles WHERE user_id = $1', [userId]),
    pool.query(
      `SELECT DISTINCT ON (p.id) p.id, p.title, p.domain, p.tags, e.kind
       FROM (
         SELECT id AS paper_id, 'own' AS kind, 1 AS rank FROM papers
           WHERE user_id = $1::int OR authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))
         UNION ALL SELECT paper_id, 'saved', 2 FROM paper_saves WHERE user_id = $1::int
         UNION ALL SELECT paper_id, 'liked', 3 FROM paper_likes WHERE user_id = $1::int
         UNION ALL SELECT paper_id, 'commented', 4 FROM paper_comments WHERE user_id = $1::int
       ) e JOIN papers p ON p.id = e.paper_id
       ORDER BY p.id, e.rank LIMIT 300`,
      [userId]
    ),
    pool.query('SELECT followee_id FROM follows WHERE follower_id = $1', [userId]),
  ])
  return {
    profile: buildProfile({
      interests: profiles[0]?.research_interests ?? [],
      engaged: engaged.map(({ kind, ...paper }) => ({ paper, kind })),
      followedIds: follows.map((row) => row.followee_id),
    }),
    seen: engaged.filter((row) => row.kind !== 'commented').map((row) => String(row.id)),
    hasInterests: (profiles[0]?.research_interests ?? []).length > 0,
  }
}

app.get('/api/papers/recommendations', auth, async (req, res) => {
  const limit = Math.max(1, Math.min(12, Number.parseInt(req.query.limit, 10) || 6))
  const [{ profile, seen, hasInterests }, candidates] = await Promise.all([loadInterestProfile(req.userId), loadCandidates()])
  res.json({
    personalised: !profile.empty,
    hasInterests,
    basedOn: topInterests(profile, 5),
    items: recommendPapers(profile, candidates, { exclude: seen, limit }),
    topics: relatedTopics(profile, candidates, { limit: 8 }),
  })
})

app.get('/api/search/suggest', optionalAuth, async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 100)
  if (q.length < 2) return res.json({ topics: [], papers: [], people: [] })
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const [candidates, { rows: papers }, { rows: people }] = await Promise.all([
    loadCandidates(),
    pool.query(
      `SELECT p.id, p.title, p.domain FROM papers p
       WHERE p.status = 'published' AND (p.title ILIKE $1 OR array_to_string(p.tags, ' ') ILIKE $1)
       ORDER BY (p.title ILIKE $2) DESC, COALESCE(p.published_at, p.created_at) DESC LIMIT 4`,
      [pattern, `${q.replace(/[\\%_]/g, '\\$&')}%`]
    ),
    pool.query(
      `SELECT u.id, u.name, u.profile_image_id, COALESCE(up.institution, '') AS institution
       FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE u.email_verified_at IS NOT NULL AND ($3::integer IS NOT NULL OR u.blocked_at IS NULL)
         AND (u.name ILIKE $1 OR array_to_string(up.research_interests, ' ') ILIKE $1)
       ORDER BY (u.name ILIKE $2) DESC, u.name LIMIT 4`,
      [pattern, `${q.replace(/[\\%_]/g, '\\$&')}%`, req.userId ?? null]
    ),
  ])
  res.json({
    topics: suggestTopics(q, candidates, { limit: 5 }),
    papers,
    people: people.map(({ profile_image_id, ...person }) => ({ ...person, avatar_url: profile_image_id ? `/api/images/${profile_image_id}` : null })),
  })
})

app.get('/api/papers/:id/related', optionalAuth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(
    `SELECT ${RECOMMEND_COLUMNS} FROM papers p JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND p.status = 'published'`,
    [req.params.id]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Paper not found' })
  res.json(similarPapers(rows[0], await loadCandidates(), { limit: 4 }))
})

app.get('/api/papers/saved', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.user_id, p.reviewed_at, p.published_at, p.created_at,
       u.name AS submitter_name, ps.created_at AS saved_at
     FROM paper_saves ps JOIN papers p ON p.id = ps.paper_id JOIN users u ON u.id = p.user_id
     WHERE ps.user_id = $1 AND p.status = 'published'
     ORDER BY ps.created_at DESC LIMIT 200`,
    [req.userId]
  )
  res.json(rows)
})

app.get('/api/papers/my-submissions', auth, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT papers.id, title, abstract, doi, domain, tags, authors, pdf_filename, pdf_size,
      status, rejection_reason, revision_note, round, resubmitted_at, reviewed_at, published_at, papers.created_at,
      papers.user_id <> $1 AS coauthored, submitter.name AS submitter_name,
      (SELECT count(*)::int FROM peer_reviews r WHERE r.paper_id = papers.id AND r.round = papers.round) AS review_count,
      (SELECT count(*)::int FROM jsonb_array_elements(papers.authors) WITH ORDINALITY AS a(v, i) WHERE i > 1 AND v ? 'user_id') AS coauthor_count,
      (SELECT count(*)::int FROM coauthor_checks c WHERE c.paper_id = papers.id AND c.round = papers.round
        AND c.draft = papers.draft AND c.decision = 'approve') AS coauthor_approvals,
      (SELECT c.decision FROM coauthor_checks c WHERE c.paper_id = papers.id AND c.round = papers.round
        AND c.draft = papers.draft AND c.user_id = $1) AS my_check
    FROM papers JOIN users submitter ON submitter.id = papers.user_id
    WHERE papers.user_id = $1 OR papers.authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))
    ORDER BY COALESCE(resubmitted_at, papers.created_at) DESC`, [req.userId])
  res.json(rows)
})

// Papers matching the viewer's saved research interests, with a score and the matching signals.
app.get('/api/papers/interest-matches', auth, async (req, res) => {
  const profile = await pool.query('SELECT research_interests FROM user_profiles WHERE user_id = $1', [req.userId])
  const interests = profile.rows[0]?.research_interests ?? []
  if (!interests.length) return res.json([])

  const { rows } = await pool.query(`
    SELECT p.id, p.user_id, p.status, p.title, p.abstract, p.domain, p.tags, p.authors, p.doi,
      p.publication_date::text AS publication_date,
      p.reviewed_at, p.published_at, p.created_at
    FROM papers p
    WHERE p.status = 'published'
      AND p.user_id <> $1
      AND EXISTS (
        SELECT 1
        FROM unnest($2::text[]) AS user_interest(interest)
        WHERE trim(user_interest.interest) <> ''
          AND (
            EXISTS (
              SELECT 1
              FROM unnest(COALESCE(p.tags, '{}'::text[])) AS paper_tag(tag)
              WHERE lower(trim(paper_tag.tag)) = lower(trim(user_interest.interest))
            )
            OR position(lower(trim(user_interest.interest)) IN lower(p.domain)) > 0
            OR position(lower(trim(user_interest.interest)) IN lower(p.title)) > 0
            OR position(lower(trim(user_interest.interest)) IN lower(p.abstract)) > 0
          )
      )
    ORDER BY COALESCE(p.publication_date, p.published_at::date, p.created_at::date) DESC, p.id DESC
    LIMIT 200`, [req.userId, interests])
  res.json(rankRecommendations(rows, interests, req.userId))
})

app.get('/api/papers/:id', optionalAuth, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(
    `SELECT p.id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors,
      p.publication_date::text AS publication_date, p.reviewed_at, p.published_at, p.created_at, p.user_id, u.name AS submitter_name, p.round, p.pdf_filename, p.pdf_size,
      (SELECT count(DISTINCT r.reviewer_id)::int FROM peer_reviews r WHERE r.paper_id = p.id) AS reviewer_count,
      (SELECT round(avg(r.overall_rating), 1)::float FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round) AS avg_rating,
      (SELECT count(*)::int FROM paper_likes pl WHERE pl.paper_id = p.id) AS like_count, (SELECT count(*)::int FROM paper_views pw WHERE pw.paper_id = p.id) AS view_count,
      EXISTS (SELECT 1 FROM paper_likes pl WHERE pl.paper_id = p.id AND pl.user_id = $2) AS liked_by_me,
      (SELECT count(*)::int FROM paper_comments pc WHERE pc.paper_id = p.id) AS comment_count,
      EXISTS (SELECT 1 FROM paper_saves ps WHERE ps.paper_id = p.id AND ps.user_id = $2) AS saved_by_me,
      (SELECT si.id FROM saved_items si WHERE si.user_id = $2 AND si.paper_id = p.id ORDER BY si.created_at DESC LIMIT 1) AS saved_item_id,
      (SELECT si.folder_id FROM saved_items si WHERE si.user_id = $2 AND si.paper_id = p.id ORDER BY si.created_at DESC LIMIT 1) AS saved_folder_id
     FROM papers p JOIN users u ON u.id = p.user_id
     WHERE p.id = $1 AND p.status = 'published'`,
    [req.params.id, req.userId ?? null]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Paper not found' })
  res.json(rows[0])
})

const approvedPaperExists = async (id) => (await pool.query("SELECT 1 FROM papers WHERE id = $1 AND status = 'published'", [id])).rowCount > 0

app.put('/api/papers/:id/like', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ error: 'liked must be true or false' })
  if (!await approvedPaperExists(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  if (req.body.liked) {
    await pool.query(`WITH inserted AS (
        INSERT INTO paper_likes (paper_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING paper_id, user_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT p.user_id, inserted.user_id, 'paper_like', 'paper', p.id, actor.name || ' liked your paper "' || left(p.title, 80) || '"'
        FROM inserted JOIN papers p ON p.id = inserted.paper_id JOIN users actor ON actor.id = inserted.user_id
        WHERE p.user_id <> inserted.user_id RETURNING id
      ) SELECT 1 FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM paper_likes WHERE paper_id = $1 AND user_id = $2', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT count(*)::int AS like_count, EXISTS (
       SELECT 1 FROM paper_likes WHERE paper_id = $1 AND user_id = $2
     ) AS liked_by_me FROM paper_likes WHERE paper_id = $1`,
    [req.params.id, req.userId]
  )
  res.json(rows[0])
})

app.put('/api/papers/:id/save', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  if (typeof req.body?.saved !== 'boolean') return res.status(400).json({ error: 'saved must be true or false' })
  if (!await approvedPaperExists(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  if (req.body.saved) {
    const folder = await ensureUnsortedFolder(req.userId)
    await pool.query(`INSERT INTO saved_items (user_id, folder_id, paper_id) SELECT $1, $2, $3
      WHERE NOT EXISTS (SELECT 1 FROM saved_items WHERE user_id = $1 AND paper_id = $3) ON CONFLICT DO NOTHING`, [req.userId, folder.id, req.params.id])
  } else {
    await pool.query('DELETE FROM saved_items WHERE user_id = $1 AND paper_id = $2', [req.userId, req.params.id])
  }
  res.json({ saved_by_me: req.body.saved })
})

const PAPER_COMMENT_COLUMNS = `c.id, c.paper_id, c.user_id, c.body, c.created_at,
  u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url`

// Guests can read comments on published papers, like post comments; writing still needs a login.
app.get('/api/papers/:id/comments', optionalAuth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  if (!await approvedPaperExists(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT ${PAPER_COMMENT_COLUMNS} FROM paper_comments c JOIN users u ON u.id = c.user_id
       WHERE c.paper_id = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)
       ORDER BY c.created_at DESC, c.id DESC LIMIT 100
     ) recent ORDER BY created_at, id`,
    [req.params.id, req.userId ?? null]
  )
  res.json(rows)
})

app.post('/api/papers/:id/comments', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  if (!body || body.length > 2000) return res.status(400).json({ error: 'Comment must be 1-2,000 characters', field: 'body' })
  const { rows } = await pool.query(`WITH inserted AS (
      INSERT INTO paper_comments (paper_id, user_id, body)
      SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM papers WHERE id = $1 AND status = 'published')
      RETURNING id, paper_id, user_id
    ), notified AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT p.user_id, inserted.user_id, 'paper_comment', 'paper', p.id, actor.name || ' commented on your paper "' || left(p.title, 80) || '"'
      FROM inserted JOIN papers p ON p.id = inserted.paper_id JOIN users actor ON actor.id = inserted.user_id
      WHERE p.user_id <> inserted.user_id RETURNING id
    ) SELECT id FROM inserted`, [req.params.id, req.userId, body])
  if (!rows[0]) return res.status(404).json({ error: 'Paper not found' })
  const comment = await pool.query(
    `SELECT ${PAPER_COMMENT_COLUMNS} FROM paper_comments c JOIN users u ON u.id = c.user_id WHERE c.id = $1`,
    [rows[0].id]
  )
  watchInBackground(scanContentForModeration({ targetType: 'paper_comment', targetId: rows[0].id, authorId: req.userId, text: body }), 'moderation_scan_failed')
  res.status(201).json(comment.rows[0])
})

app.delete('/api/paper-comments/:id', auth, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Comment not found' })
  const { rows } = await pool.query(
    `WITH d AS (
       DELETE FROM paper_comments c USING papers p
       WHERE c.id = $1 AND p.id = c.paper_id AND (c.user_id = $2 OR p.user_id = $2 OR $3)
       RETURNING c.id, c.paper_id, c.user_id, p.user_id AS submitter_id
     ), logged AS (
       INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       SELECT $2, 'paper_comment.remove', 'paper_comment', d.id::text, jsonb_build_object('paperId', d.paper_id, 'authorId', d.user_id)
       FROM d WHERE d.user_id <> $2 AND d.submitter_id <> $2
     )
     SELECT count(*)::int AS n FROM d`,
    [req.params.id, req.userId, isModerator(req)]
  )
  if (!rows[0].n) return res.status(404).json({ error: 'Comment not found' })
  res.status(204).end()
})

app.post('/api/posts', auth, writeLimiter, upload.single('image'), async (req, res) => {
  const body = String(req.body?.body ?? '').trim()
  const mime = req.file && sniffImage(req.file.buffer)
  if (req.file && !mime) return res.status(400).json({ error: 'Image must be a JPEG, PNG, GIF or WebP file' })
  if (!body && !req.file) return res.status(400).json({ error: 'Write something or add an image' })
  if (body.length > 5000) return res.status(400).json({ error: 'Post must be under 5000 characters' })

  const { rows } = await pool.query(
    `WITH img AS (INSERT INTO images (user_id, mime, data) SELECT $1, $3, $4 WHERE $4::bytea IS NOT NULL RETURNING id)
     INSERT INTO posts (user_id, body, image_id) VALUES ($1, $2, (SELECT id FROM img)) RETURNING id`,
    [req.userId, body, mime ?? null, req.file?.buffer ?? null]
  )
  const created = await pool.query(`${POST_SELECT} WHERE p.id = $1`, [rows[0].id, req.userId])
  if (body || req.file) {
    watchInBackground(scanContentForModeration({
      targetType: 'post',
      targetId: rows[0].id,
      authorId: req.userId,
      text: body,
      imageBuffer: req.file?.buffer ?? null,
      imageMime: mime ?? null,
    }), 'moderation_scan_failed')
  }
  res.status(201).json(created.rows[0])
})

app.patch('/api/posts/:id', auth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  if (typeof req.body?.body !== 'string') return res.status(400).json({ error: 'Post text is required', field: 'body' })
  const body = req.body.body.trim()
  if (body.length > 5000) return res.status(400).json({ error: 'Post must be under 5000 characters', field: 'body' })
  const existing = await pool.query('SELECT image_id FROM posts WHERE id = $1 AND user_id = $2', [req.params.id, req.userId])
  if (!existing.rows[0]) return res.status(404).json({ error: 'Post not found' })
  if (!body && !existing.rows[0].image_id) return res.status(400).json({ error: 'Write something or add an image', field: 'body' })
  const updated = await pool.query(
    `UPDATE posts SET body = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING id`,
    [req.params.id, req.userId, body]
  )
  const result = await pool.query(`${POST_SELECT} WHERE p.id = $1`, [updated.rows[0].id, req.userId])
  if (body) watchInBackground(scanContentForModeration({ targetType: 'post', targetId: updated.rows[0].id, authorId: req.userId, text: body }), 'moderation_scan_failed')
  res.json(result.rows[0])
})

const STORY_SELECT = `SELECT s.id, s.user_id, s.kind, s.audience, s.caption, s.created_at, s.expires_at, s.clip_start, s.clip_end, s.part, s.parts, s.background, s.overlay,
    '/api/images/' || s.image_id::text AS image_url, '/api/story-media/' || s.media_id::text AS media_url,
    u.name, CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
    EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = $1) AS seen,
    CASE WHEN s.user_id = $1 THEN (SELECT count(*)::int FROM story_views v WHERE v.story_id = s.id AND v.viewer_id <> s.user_id) END AS view_count,
    CASE WHEN EXISTS (SELECT 1 FROM story_polls x WHERE x.story_id = s.id) THEN 'poll'
      WHEN EXISTS (SELECT 1 FROM story_questions x WHERE x.story_id = s.id) THEN 'question'
      WHEN EXISTS (SELECT 1 FROM story_quizzes x WHERE x.story_id = s.id) THEN 'quiz' END AS sticker,
    (SELECT r.type FROM story_reactions r WHERE r.story_id = s.id AND r.user_id = $1) AS my_reaction,
    s.original_story_id, (SELECT o.name FROM stories os JOIN users o ON o.id = os.user_id WHERE os.id = s.original_story_id) AS reshared_from,
    (s.user_id <> $1 AND s.original_story_id IS NULL AND s.audience <> 'close_friends'
      AND EXISTS (SELECT 1 FROM story_mentions m WHERE m.story_id = s.id AND m.user_id = $1)
      AND NOT EXISTS (SELECT 1 FROM story_reshares rs WHERE rs.original_story_id = s.id AND rs.reshared_by_user_id = $1)) AS can_reshare
  FROM stories s JOIN users u ON u.id = s.user_id`
// Followers see 'followers' stories, mutual followers also see 'friends' stories, and people on the
// owner's close friends list see 'close_friends' stories (see stories/routes.js).
const STORY_VISIBLE = `s.expires_at > now() AND u.blocked_at IS NULL AND ${storyAudienceSql('s', '$1')}`
const storyUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: STORY_VIDEO_MAX_BYTES, files: 1, fields: 10, fieldSize: 64 * 1024 } })

app.get('/api/stories', auth, async (req, res) => {
  const { rows } = await pool.query(`${STORY_SELECT} WHERE ${STORY_VISIBLE} ORDER BY s.created_at DESC, s.part NULLS FIRST LIMIT 300`, [req.userId])
  res.json(groupStories(rows, req.userId))
})

app.post('/api/stories', auth, writeLimiter, (req, res, next) => storyUpload.single('media')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Videos must be 40 MB or smaller and photos 5 MB or smaller', field: 'media' })
  return next(err)
}), async (req, res) => {
  const kind = String(req.body?.kind ?? (req.file ? 'image' : ''))
  if (!STORY_KINDS.includes(kind)) return res.status(400).json({ error: 'Choose a photo or video, or write some text' })
  const overlay = parseOverlay(req.body?.overlay)
  if (overlay.error) return res.status(400).json({ error: overlay.error, field: 'overlay' })
  const audience = req.body?.audience === undefined || req.body.audience === '' ? 'followers' : String(req.body.audience)
  if (!['followers', 'friends', 'close_friends'].includes(audience)) return res.status(400).json({ error: 'Choose who can see your story', field: 'audience' })

  let mime = null
  let parts = [null]
  let background = null
  if (kind === 'text') {
    background = String(req.body?.background ?? '')
    if (!STORY_BACKGROUNDS.includes(background)) return res.status(400).json({ error: 'Choose a background for your text story' })
    if (!overlay.layers.length) return res.status(400).json({ error: 'Write something for your text story' })
  } else {
    if (!req.file) return res.status(400).json({ error: kind === 'video' ? 'Choose a video for your story' : 'Choose a photo for your story', field: 'media' })
    if (kind === 'image') {
      mime = sniffImage(req.file.buffer)
      if (!mime) return res.status(400).json({ error: 'Photo must be a JPEG, PNG, GIF or WebP image', field: 'media' })
      if (req.file.size > STORY_IMAGE_MAX_BYTES) return res.status(413).json({ error: 'Photos must be 5 MB or smaller', field: 'media' })
    } else {
      mime = sniffVideo(req.file.buffer)
      if (!mime) return res.status(400).json({ error: 'Video must be an MP4, MOV or WebM file', field: 'media' })
      const reported = Number(req.body?.duration)
      const duration = (mime === 'video/webm' ? null : mp4Duration(req.file.buffer)) ?? (Number.isFinite(reported) && reported > 0 ? reported : null)
      if (!duration) return res.status(400).json({ error: 'This video could not be read. Try another one.', field: 'media' })
      if (duration > STORY_VIDEO_MAX_SECONDS + 0.5) return res.status(400).json({ error: `Videos can be up to ${STORY_VIDEO_MAX_SECONDS} seconds long`, field: 'media' })
      parts = splitVideo(Math.min(duration, STORY_VIDEO_MAX_SECONDS))
    }
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let mentioned = []
    if (overlay.mentionIds.length) {
      const friends = await client.query(
        `SELECT u.id, u.name FROM users u
         WHERE u.id = ANY($2::int[]) AND u.blocked_at IS NULL
           AND EXISTS (SELECT 1 FROM follows a WHERE a.follower_id = $1 AND a.followee_id = u.id)
           AND EXISTS (SELECT 1 FROM follows b WHERE b.follower_id = u.id AND b.followee_id = $1)`,
        [req.userId, overlay.mentionIds]
      )
      if (friends.rows.length !== overlay.mentionIds.length) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'You can only mention friends: people you follow who follow you back', field: 'overlay' })
      }
      mentioned = friends.rows
    }
    const names = new Map(mentioned.map((friend) => [friend.id, friend.name]))
    const layers = overlay.layers.map((layer) => (layer.type === 'mention' ? { ...layer, name: names.get(layer.user_id) } : layer))

    const active = await client.query('SELECT count(*)::int AS n FROM stories WHERE user_id = $1 AND expires_at > now()', [req.userId])
    if (active.rows[0].n + parts.length > STORY_ACTIVE_LIMIT) {
      await client.query('ROLLBACK')
      const left = Math.max(0, STORY_ACTIVE_LIMIT - active.rows[0].n)
      return res.status(400).json({
        error: parts.length > 1
          ? `This video makes ${parts.length} stories but you have room for ${left}. You can have ${STORY_ACTIVE_LIMIT} stories at a time.`
          : `You can have ${STORY_ACTIVE_LIMIT} stories at a time. Delete one or wait for it to expire.`,
      })
    }

    let imageId = null
    let mediaId = null
    if (kind === 'image') {
      imageId = (await client.query('INSERT INTO images (user_id, mime, data) VALUES ($1, $2, $3) RETURNING id', [req.userId, mime, req.file.buffer])).rows[0].id
    } else if (kind === 'video') {
      mediaId = (await client.query('INSERT INTO story_media (user_id, mime, data, duration) VALUES ($1, $2, $3, $4) RETURNING id',
        [req.userId, mime, req.file.buffer, parts[parts.length - 1].end])).rows[0].id
    }
    const ids = []
    for (const [index, part] of parts.entries()) {
      const { rows } = await client.query(
        `INSERT INTO stories (user_id, kind, image_id, media_id, clip_start, clip_end, part, parts, background, overlay, audience)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11) RETURNING id`,
        [req.userId, kind, imageId, mediaId, part?.start ?? null, part?.end ?? null, part ? index + 1 : null, part ? parts.length : null, background, JSON.stringify(layers), audience]
      )
      ids.push(rows[0].id)
    }
    if (mentioned.length) {
      await client.query('INSERT INTO story_mentions (story_id, user_id) SELECT $1::bigint, unnest($2::int[]) ON CONFLICT DO NOTHING', [ids[0], mentioned.map((friend) => friend.id)])
      await client.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
         SELECT unnest($2::int[]), actor.id, 'story_mention', 'story', actor.id, actor.name || ' mentioned you in their story'
         FROM users actor WHERE actor.id = $1::int`,
        [req.userId, mentioned.map((friend) => friend.id)]
      )
    }
    await client.query('COMMIT')
    const created = await pool.query(`${STORY_SELECT} WHERE s.id = ANY($2::bigint[])`, [req.userId, ids])
    res.status(201).json({ items: groupStories(created.rows, req.userId)[0]?.items ?? [] })
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
})

// Video bytes for stories. Supports byte ranges so browsers can stream and seek to each 15 second part.
app.get('/api/story-media/:id', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end()
  const { rows } = await pool.query('SELECT mime, octet_length(data)::bigint AS size FROM story_media WHERE id = $1', [req.params.id])
  if (!rows[0]) return res.status(404).end()
  const size = Number(rows[0].size)
  const headers = { 'Content-Type': rows[0].mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', 'Cross-Origin-Resource-Policy': 'same-origin' }
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '').trim())
  let start = 0
  let end = size - 1
  if (match && (match[1] || match[2])) {
    if (match[1] === '') start = Math.max(0, size - Number(match[2]))
    else {
      start = Number(match[1])
      if (match[2]) end = Math.min(Number(match[2]), size - 1)
    }
    if (start > end || start >= size) return res.status(416).set({ ...headers, 'Content-Range': `bytes */${size}` }).end()
    end = Math.min(end, start + 4 * 1024 * 1024 - 1)
  }
  const length = end - start + 1
  const chunk = await pool.query('SELECT substring(data FROM $2 FOR $3) AS bytes FROM story_media WHERE id = $1', [req.params.id, start + 1, length])
  if (!chunk.rows[0]) return res.status(404).end()
  res.status(match && (match[1] || match[2]) ? 206 : 200).set({
    ...headers,
    'Content-Length': String(length),
    ...(match && (match[1] || match[2]) ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  }).end(chunk.rows[0].bytes)
})

app.get('/api/stories/:id/viewers', auth, async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) return res.status(404).json({ error: 'Story not found' })
  const story = await pool.query('SELECT user_id FROM stories WHERE id = $1', [req.params.id])
  if (!story.rows[0] || String(story.rows[0].user_id) !== String(req.userId)) return res.status(404).json({ error: 'Story not found' })
  const { rows } = await pool.query(
    `SELECT u.id, u.name, v.viewed_at,
       CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url,
       EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $2 AND f.followee_id = u.id) AS followed_by_me
     FROM story_views v JOIN users u ON u.id = v.viewer_id
     WHERE v.story_id = $1 AND v.viewer_id <> $2 AND u.blocked_at IS NULL
     ORDER BY v.viewed_at DESC LIMIT 500`,
    [req.params.id, req.userId],
  )
  res.json(rows)
})

// Changes who can see a story; all parts of a split video change together.
app.put('/api/stories/:id/audience', auth, writeLimiter, async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) return res.status(404).json({ error: 'Story not found' })
  const audience = String(req.body?.audience ?? '')
  if (!['followers', 'friends', 'close_friends'].includes(audience)) return res.status(400).json({ error: 'Choose who can see your story', field: 'audience' })
  const { rows } = await pool.query(
    `UPDATE stories s SET audience = $3
     FROM stories target
     WHERE target.id = $1 AND target.user_id = $2 AND s.user_id = $2
       AND (s.id = target.id OR (target.media_id IS NOT NULL AND s.media_id = target.media_id))
     RETURNING s.id`,
    [req.params.id, req.userId, audience],
  )
  if (!rows.length) return res.status(404).json({ error: 'Story not found' })
  res.json({ audience, ids: rows.map((row) => String(row.id)) })
})

app.post('/api/stories/:id/view', auth, async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) return res.status(404).json({ error: 'Story not found' })
  const { rowCount } = await pool.query(
    `INSERT INTO story_views (story_id, viewer_id)
     SELECT s.id, $1 FROM stories s JOIN users u ON u.id = s.user_id WHERE s.id = $2 AND ${STORY_VISIBLE}
     ON CONFLICT DO NOTHING`,
    [req.userId, req.params.id]
  )
  const exists = rowCount || (await pool.query('SELECT 1 FROM story_views WHERE story_id = $1 AND viewer_id = $2', [req.params.id, req.userId])).rowCount
  if (!exists) return res.status(404).json({ error: 'Story not found' })
  res.status(204).end()
})

const removeUnusedStoryMedia = (db) => db.query(
  `DELETE FROM story_media m WHERE m.created_at < now() - interval '10 minutes' AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.media_id = m.id)`
)

app.delete('/api/stories/:id', auth, async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) return res.status(404).json({ error: 'Story not found' })
  const { rows } = await pool.query(
    `WITH gone AS (DELETE FROM stories WHERE id = $1 AND user_id = $2 RETURNING image_id, media_id),
     images_gone AS (DELETE FROM images i WHERE i.id IN (SELECT image_id FROM gone WHERE image_id IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.image_id = i.id AND s.id <> $1))
     SELECT media_id FROM gone`,
    [req.params.id, req.userId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Story not found' })
  if (rows[0].media_id) {
    await pool.query('DELETE FROM story_media m WHERE m.id = $1 AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.media_id = m.id)', [rows[0].media_id])
  }
  res.status(204).end()
})

const removeExpiredStories = () => pool.query(
  `WITH gone AS (
     DELETE FROM stories s WHERE s.expires_at < now() - interval '1 hour'
       AND NOT EXISTS (SELECT 1 FROM story_highlight_items h WHERE h.story_id = s.id)
     RETURNING s.id, s.image_id)
   DELETE FROM images i WHERE i.id IN (SELECT image_id FROM gone WHERE image_id IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.image_id = i.id AND s.id NOT IN (SELECT id FROM gone))`
).then(() => removeUnusedStoryMedia(pool))
  .catch((err) => log('error', 'story_cleanup_failed', { code: err.code ?? 'unknown' }))
setInterval(removeExpiredStories, 60 * 60 * 1000).unref()

// Reels: short vertical videos. Browsers upload the file straight to ImageKit with a short-lived signature,
// then publish it here; the server re-reads the file from ImageKit and only trusts what ImageKit reports.
const REEL_PAGE = 8
const REEL_COLUMNS = `r.id, r.user_id, r.caption, r.video_url, r.mime, r.duration, r.width, r.height,
  CASE WHEN r.cover_image_id IS NULL THEN r.thumbnail_url ELSE '/api/images/' || r.cover_image_id::text END AS thumbnail_url,
  r.trim_start, r.trim_end, r.crop, r.filter, r.audio_muted, r.hide_counts, r.comments_off, r.alt_text, r.location,
  CASE WHEN r.user_id = $1 THEN r.view_count END AS view_count, r.created_at, u.name AS author_name,
  CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
  CASE WHEN r.hide_counts AND r.user_id <> $1 THEN NULL
    ELSE (SELECT count(*)::int FROM reel_likes l WHERE l.reel_id = r.id) END AS like_count,
  EXISTS (SELECT 1 FROM reel_likes l WHERE l.reel_id = r.id AND l.user_id = $1) AS liked_by_me,
  (SELECT count(*)::int FROM reel_comments c WHERE c.reel_id = r.id) AS comment_count,
  EXISTS (SELECT 1 FROM reel_saves s WHERE s.reel_id = r.id AND s.user_id = $1) AS saved_by_me,
  EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followee_id = r.user_id) AS following_author,
  COALESCE((SELECT json_agg(json_build_object('id', tu.id, 'name', tu.name) ORDER BY lower(tu.name))
    FROM reel_tags t JOIN users tu ON tu.id = t.user_id WHERE t.reel_id = r.id AND tu.blocked_at IS NULL), '[]') AS tags`
const REEL_COMMENT_COLUMNS = `c.id, c.reel_id, c.user_id, c.parent_id, c.body, c.created_at, u.name AS author_name,
  CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
  (SELECT count(*)::int FROM reel_comment_likes cl WHERE cl.comment_id = c.id) AS like_count,
  EXISTS (SELECT 1 FROM reel_comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = $2) AS liked_by_me`
const reelsOff = (res) => res.status(503).json({ error: 'Reels uploads are not set up on this server yet' })

const removeReelFile = async (fileId) => {
  if (!IMAGEKIT) return
  try {
    if (await deleteFile(IMAGEKIT, fileId)) return
  } catch { /* retried below */ }
  await pool.query('INSERT INTO reel_file_trash (file_id) VALUES ($1) ON CONFLICT DO NOTHING', [fileId])
}

app.get('/api/reels/config', auth, (_req, res) => {
  res.json({ enabled: !!IMAGEKIT, max_bytes: 100 * 1024 * 1024, max_seconds: 180 })
})

app.get('/api/reels/upload-auth', auth, writeLimiter, (req, res) => {
  if (!IMAGEKIT) return reelsOff(res)
  res.set('Cache-Control', 'no-store').json(uploadAuth(IMAGEKIT, req.userId, req.query.ext))
})

app.get('/api/reels', auth, async (req, res) => {
  const values = [req.userId]
  const where = ['u.blocked_at IS NULL']
  const userId = typeof req.query.user === 'string' && isPgId(req.query.user) ? req.query.user : null
  if (userId) where.push(`r.user_id = $${values.push(userId)}`)
  if (req.query.saved === '1') where.push('EXISTS (SELECT 1 FROM reel_saves s WHERE s.reel_id = r.id AND s.user_id = $1)')
  const first = typeof req.query.first === 'string' && isPgBigId(req.query.first) ? req.query.first : null
  if (first) where.push(`r.id <> $${values.push(first)}`)
  const cursor = typeof req.query.after === 'string' ? /^(\d{4}-\d\d-\d\dT[\d:.]+Z)_(\d{1,18})$/.exec(req.query.after) : null
  if (cursor && !Number.isNaN(Date.parse(cursor[1]))) {
    where.push(`(r.created_at, r.id) < ($${values.push(cursor[1])}::timestamptz, $${values.push(cursor[2])}::bigint)`)
  }
  const { rows } = await pool.query(
    `SELECT ${REEL_COLUMNS} FROM reels r JOIN users u ON u.id = r.user_id
     WHERE ${where.join(' AND ')} ORDER BY r.created_at DESC, r.id DESC LIMIT ${REEL_PAGE + 1}`,
    values,
  )
  const items = rows.slice(0, REEL_PAGE)
  if (first && !cursor) {
    const pinned = await pool.query(
      `SELECT ${REEL_COLUMNS} FROM reels r JOIN users u ON u.id = r.user_id WHERE r.id = $2 AND u.blocked_at IS NULL`,
      [req.userId, first],
    )
    if (pinned.rows[0]) items.unshift(pinned.rows[0])
  }
  const last = rows.length > REEL_PAGE ? rows[REEL_PAGE - 1] : null
  res.json({ items, next: last ? `${new Date(last.created_at).toISOString()}_${last.id}` : null })
})

const reelForm = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 30 } })
const reelOne = (viewerId, id) => pool.query(`SELECT ${REEL_COLUMNS} FROM reels r JOIN users u ON u.id = r.user_id WHERE r.id = $2`, [viewerId, id])

app.get('/api/reels/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  const { rows } = await pool.query(`SELECT ${REEL_COLUMNS} FROM reels r JOIN users u ON u.id = r.user_id WHERE r.id = $2 AND u.blocked_at IS NULL`, [req.userId, req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'Reel not found' })
  res.json(rows[0])
})

app.post('/api/reels', auth, writeLimiter, (req, res, next) => reelForm.single('cover')(req, res, (err) => {
  if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The cover photo must be 2 MB or smaller' : 'The reel could not be read', field: 'cover' })
  next()
}), async (req, res) => {
  if (!IMAGEKIT) return reelsOff(res)
  const fileId = req.body?.fileId
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.replace(/\r\n?/g, '\n').trim() : ''
  const captionError = reelCaptionProblem(req.body?.caption)
  if (captionError) return res.status(400).json({ error: captionError, field: 'caption' })
  if (!isFileId(fileId)) return res.status(400).json({ error: 'Upload the video first' })
  const coverMime = req.file ? sniffImage(req.file.buffer) : null
  if (req.file && !['image/jpeg', 'image/png', 'image/webp'].includes(coverMime)) return res.status(400).json({ error: 'The cover photo must be a JPEG, PNG or WebP image', field: 'cover' })
  let file
  try { file = await fileDetails(IMAGEKIT, fileId) } catch (err) {
    log('error', 'reel_details_failed', { message: err.message })
    return res.status(502).json({ error: 'Could not reach the video service. Please try again.' })
  }
  const problem = reelFileProblem(file, IMAGEKIT, req.userId)
  if (problem) {
    if (typeof file?.filePath === 'string' && file.filePath.startsWith(`${reelUserFolder(req.userId)}/`)) await removeReelFile(fileId)
    return res.status(400).json({ error: problem })
  }
  const duration = Number.isFinite(file.duration) && file.duration > 0 ? file.duration : null
  const parsed = parseReelOptions(req.body, duration)
  if (parsed.error) return res.status(400).json({ error: parsed.error, field: parsed.field })
  const options = parsed.value
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    let tagged = []
    if (options.tags.length) {
      tagged = (await client.query('SELECT id FROM users WHERE id = ANY($1::int[]) AND id <> $2 AND blocked_at IS NULL', [options.tags, req.userId])).rows.map((row) => row.id)
    }
    const cover = req.file
      ? (await client.query('INSERT INTO images (user_id, mime, data) VALUES ($1, $2, $3) RETURNING id', [req.userId, coverMime, req.file.buffer])).rows[0].id
      : null
    // Serve the original upload: plain ImageKit video URLs go through its video processing, which has a
    // monthly quota and returns 403 once it is used up. Crop, trim and filters are applied by the player instead.
    const videoUrl = `${IMAGEKIT.endpoint}/tr:orig-true${file.url.slice(IMAGEKIT.endpoint.length).split('?')[0]}`
    const { rows } = await client.query(
      `INSERT INTO reels (user_id, caption, file_id, video_url, mime, file_size, duration, width, height, cover_image_id,
         trim_start, trim_end, crop, filter, audio_muted, hide_counts, comments_off, alt_text, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17, $18, $19) RETURNING id`,
      [req.userId, caption, fileId, videoUrl, file.mime, file.size, duration,
        Number.isSafeInteger(file.width) ? file.width : null, Number.isSafeInteger(file.height) ? file.height : null, cover,
        options.trimStart, options.trimEnd, JSON.stringify(options.crop), options.filter, options.audioMuted,
        options.hideCounts, options.commentsOff, options.altText, options.location],
    )
    const reelId = rows[0].id
    if (tagged.length) {
      await client.query('INSERT INTO reel_tags (reel_id, user_id) SELECT $1::bigint, unnest($2::int[]) ON CONFLICT DO NOTHING', [reelId, tagged])
      await client.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
         SELECT unnest($2::int[]), actor.id, 'reel_tag', 'reel', $3::bigint, actor.name || ' tagged you in their reel'
         FROM users actor WHERE actor.id = $1::int`,
        [req.userId, tagged, reelId],
      )
    }
    await client.query('COMMIT')
    res.status(201).json((await reelOne(req.userId, reelId)).rows[0])
  } catch (err) {
    await client.query('ROLLBACK')
    if (err.code === '23505') return res.status(409).json({ error: 'This video is already shared as a reel' })
    throw err
  } finally {
    client.release()
  }
})

app.patch('/api/reels/:id', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  const parsed = parseReelSettings(req.body ?? {})
  if (parsed.error) return res.status(400).json({ error: parsed.error, field: parsed.field })
  const sets = []
  const values = [req.params.id, req.userId]
  if (req.body?.caption !== undefined) {
    const captionError = reelCaptionProblem(req.body.caption)
    if (captionError) return res.status(400).json({ error: captionError, field: 'caption' })
    sets.push(`caption = $${values.push(String(req.body.caption).replace(/\r\n?/g, '\n').trim())}`)
  }
  const columns = { altText: 'alt_text', location: 'location', hideCounts: 'hide_counts', commentsOff: 'comments_off' }
  for (const [key, column] of Object.entries(columns)) if (key in parsed.value) sets.push(`${column} = $${values.push(parsed.value[key])}`)
  if (!sets.length) return res.status(400).json({ error: 'Nothing to change' })
  const { rowCount } = await pool.query(`UPDATE reels SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2`, values)
  if (!rowCount) return res.status(404).json({ error: 'Reel not found' })
  res.json((await reelOne(req.userId, req.params.id)).rows[0])
})

app.post('/api/reels/:id/view', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  await pool.query('UPDATE reels SET view_count = view_count + 1 WHERE id = $1 AND user_id <> $2', [req.params.id, req.userId])
  res.status(204).end()
})

app.put('/api/reels/:id/like', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ error: 'liked must be true or false' })
  const reel = await pool.query('SELECT 1 FROM reels WHERE id = $1', [req.params.id])
  if (!reel.rows[0]) return res.status(404).json({ error: 'Reel not found' })
  if (req.body.liked) {
    await pool.query(`WITH inserted AS (
        INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING reel_id, user_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT r.user_id, inserted.user_id, 'reel_like', 'reel', r.id, actor.name || ' liked your reel'
        FROM inserted JOIN reels r ON r.id = inserted.reel_id JOIN users actor ON actor.id = inserted.user_id
        WHERE r.user_id <> inserted.user_id RETURNING id
      ) SELECT reel_id FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM reel_likes WHERE reel_id = $1 AND user_id = $2', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT count(*)::int AS like_count, EXISTS (SELECT 1 FROM reel_likes WHERE reel_id = $1 AND user_id = $2) AS liked_by_me
     FROM reel_likes WHERE reel_id = $1`,
    [req.params.id, req.userId],
  )
  res.json(rows[0])
})

app.put('/api/reels/:id/save', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  if (typeof req.body?.saved !== 'boolean') return res.status(400).json({ error: 'saved must be true or false' })
  const reel = await pool.query('SELECT 1 FROM reels WHERE id = $1', [req.params.id])
  if (!reel.rows[0]) return res.status(404).json({ error: 'Reel not found' })
  if (req.body.saved) await pool.query('INSERT INTO reel_saves (reel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.id, req.userId])
  else await pool.query('DELETE FROM reel_saves WHERE reel_id = $1 AND user_id = $2', [req.params.id, req.userId])
  res.json({ saved_by_me: req.body.saved })
})

app.get('/api/reels/:id/comments', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT ${REEL_COMMENT_COLUMNS} FROM reel_comments c JOIN users u ON u.id = c.user_id
       WHERE c.reel_id = $1 ORDER BY c.created_at DESC, c.id DESC LIMIT 300
     ) recent ORDER BY created_at, id`,
    [req.params.id, req.userId],
  )
  res.json(rows)
})

app.post('/api/reels/:id/comments', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  if (!body || body.length > 2000) return res.status(400).json({ error: 'Comment must be 1-2,000 characters', field: 'body' })
  const rawParent = req.body?.parentId
  if (rawParent != null && !isPgBigId(String(rawParent))) return res.status(400).json({ error: 'parentId must be a comment id', field: 'parentId' })
  const target = await pool.query('SELECT user_id, comments_off FROM reels WHERE id = $1', [req.params.id])
  if (!target.rows[0]) return res.status(404).json({ error: 'Reel not found' })
  if (target.rows[0].comments_off && String(target.rows[0].user_id) !== String(req.userId)) {
    return res.status(403).json({ error: 'Commenting is turned off for this reel' })
  }
  let parent = null
  if (rawParent != null) {
    const found = await pool.query('SELECT id, user_id, parent_id FROM reel_comments WHERE id = $1 AND reel_id = $2', [String(rawParent), req.params.id])
    if (!found.rows[0]) return res.status(404).json({ error: 'The comment you are replying to was deleted' })
    parent = found.rows[0]
  }
  const parentId = parent ? (parent.parent_id ?? parent.id) : null
  const parentAuthor = parent ? parent.user_id : null
  const { rows } = await pool.query(`WITH inserted AS (
      INSERT INTO reel_comments (reel_id, user_id, body, parent_id)
      SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM reels WHERE id = $1 AND (NOT comments_off OR user_id = $2))
      RETURNING id, reel_id, user_id
    ), notified AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT r.user_id, inserted.user_id, 'reel_comment', 'reel', r.id, actor.name || ' commented on your reel'
      FROM inserted JOIN reels r ON r.id = inserted.reel_id JOIN users actor ON actor.id = inserted.user_id
      WHERE r.user_id <> inserted.user_id AND r.user_id IS DISTINCT FROM $5::int RETURNING id
    ), replied AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT $5::int, inserted.user_id, 'reel_comment_reply', 'reel', inserted.reel_id, actor.name || ' replied to your comment on a reel'
      FROM inserted JOIN users actor ON actor.id = inserted.user_id
      WHERE $5::int IS NOT NULL AND $5::int <> inserted.user_id RETURNING id
    ) SELECT id FROM inserted`, [req.params.id, req.userId, body, parentId, parentAuthor])
  if (!rows[0]) return res.status(404).json({ error: 'Reel not found' })
  const comment = await pool.query(`SELECT ${REEL_COMMENT_COLUMNS} FROM reel_comments c JOIN users u ON u.id = c.user_id WHERE c.id = $1`, [rows[0].id, req.userId])
  watchInBackground(scanContentForModeration({ targetType: 'reel_comment', targetId: rows[0].id, authorId: req.userId, text: body }), 'moderation_scan_failed')
  res.status(201).json(comment.rows[0])
})

app.put('/api/reel-comments/:id/like', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Comment not found' })
  if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ error: 'liked must be true or false' })
  const found = await pool.query('SELECT 1 FROM reel_comments WHERE id = $1', [req.params.id])
  if (!found.rows[0]) return res.status(404).json({ error: 'Comment not found' })
  if (req.body.liked) {
    await pool.query(`WITH inserted AS (
        INSERT INTO reel_comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING comment_id, user_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT c.user_id, inserted.user_id, 'reel_comment_like', 'reel', c.reel_id, actor.name || ' liked your comment on a reel'
        FROM inserted JOIN reel_comments c ON c.id = inserted.comment_id JOIN users actor ON actor.id = inserted.user_id
        WHERE c.user_id <> inserted.user_id RETURNING id
      ) SELECT comment_id FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM reel_comment_likes WHERE comment_id = $1 AND user_id = $2', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT count(*)::int AS like_count, EXISTS (SELECT 1 FROM reel_comment_likes WHERE comment_id = $1 AND user_id = $2) AS liked_by_me
     FROM reel_comment_likes WHERE comment_id = $1`,
    [req.params.id, req.userId],
  )
  res.json(rows[0])
})

app.delete('/api/reel-comments/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Comment not found' })
  const { rows } = await pool.query(
    `WITH d AS (
       DELETE FROM reel_comments c USING reels r
       WHERE c.id = $1 AND r.id = c.reel_id AND (c.user_id = $2 OR r.user_id = $2 OR $3)
       RETURNING c.id, c.reel_id, c.user_id, r.user_id AS owner_id
     ), logged AS (
       INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       SELECT $2, 'reel_comment.remove', 'reel_comment', d.id::text, jsonb_build_object('reelId', d.reel_id, 'authorId', d.user_id)
       FROM d WHERE d.user_id <> $2 AND d.owner_id <> $2
     )
     SELECT count(*)::int AS n FROM d`,
    [req.params.id, req.userId, isModerator(req)],
  )
  if (!rows[0].n) return res.status(404).json({ error: 'Comment not found' })
  res.status(204).end()
})

app.delete('/api/reels/:id', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Reel not found' })
  const { rows } = await pool.query(
    `WITH d AS (DELETE FROM reels WHERE id = $1 AND (user_id = $2 OR $3) RETURNING id, user_id, file_id, cover_image_id),
     covers AS (DELETE FROM images WHERE id IN (SELECT cover_image_id FROM d WHERE cover_image_id IS NOT NULL)),
     logged AS (
       INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       SELECT $2, 'reel.remove', 'reel', d.id::text, jsonb_build_object('authorId', d.user_id)
       FROM d WHERE d.user_id <> $2
     )
     SELECT file_id FROM d`,
    [req.params.id, req.userId, isModerator(req)],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Reel not found' })
  await removeReelFile(rows[0].file_id)
  res.status(204).end()
})

// Hourly: retry ImageKit deletes that failed, and remove uploads that were never published as a reel
// (cancelled uploads, or reels of deleted accounts). Only files inside the reels folder are touched.
const cleanReelFiles = async () => {
  if (!IMAGEKIT) return
  try {
    const trash = await pool.query('SELECT file_id FROM reel_file_trash ORDER BY created_at LIMIT 50')
    for (const { file_id: fileId } of trash.rows) {
      if (await deleteFile(IMAGEKIT, fileId).catch(() => false)) await pool.query('DELETE FROM reel_file_trash WHERE file_id = $1', [fileId])
    }
    const files = await listReelFiles(IMAGEKIT)
    const stale = files.filter((file) => isFileId(file.fileId) && file.filePath?.startsWith(`${REEL_FOLDER}/`)
      && Date.now() - Date.parse(file.createdAt) > 6 * 60 * 60 * 1000)
    if (!stale.length) return
    const known = await pool.query('SELECT file_id FROM reels WHERE file_id = ANY($1::text[])', [stale.map((file) => file.fileId)])
    const keep = new Set(known.rows.map((row) => row.file_id))
    for (const file of stale) if (!keep.has(file.fileId)) await deleteFile(IMAGEKIT, file.fileId).catch(() => false)
  } catch (err) {
    log('error', 'reel_cleanup_failed', { message: err.message })
  }
}
setInterval(cleanReelFiles, 60 * 60 * 1000).unref()
setInterval(() => {
  pool.query("DELETE FROM login_events WHERE created_at < now() - interval '90 days'")
    .catch((err) => log('error', 'login_events_cleanup_failed', { message: err.message }))
}, 6 * 60 * 60 * 1000).unref()

// SNARP Docs: collaborative research documents (REST here, live editing over the /collaboration WebSocket).
const collaboration = createCollaborationServer({ pool, jwtSecret: JWT_SECRET })
app.use('/api/docs', createDocumentsRouter({ pool, auth, writeLimiter, jwtSecret: JWT_SECRET, collaboration }))
app.use('/api/settings', createSettingsRouter({ pool, auth, writeLimiter }))

// SNARP Guide: the help assistant. Answers stream back as plain text.
const ASSISTANT = assistantConfig()
// Staff-only pages (moderator dashboard, admin console) are described only to moderators and the Super Admin.
const ASSISTANT_SECTIONS = ASSISTANT ? splitGuide(loadGuide()) : []
const ASSISTANT_STAFF_SECTIONS = ASSISTANT ? [...ASSISTANT_SECTIONS, ...splitGuide(loadGuide(new URL('./assistant-guide-staff.md', import.meta.url)))] : []
// Groq tells us how long to wait when its per-minute token budget is used up; wait once if it is short.
const groqRetryMs = (err) => {
  const match = /try again in ([\d.]+)(ms|s)\b/i.exec(err.detail ?? '')
  const ms = match ? Number(match[1]) * (match[2].toLowerCase() === 'ms' ? 1 : 1000) : NaN
  return err.status === 429 && Number.isFinite(ms) && ms <= 12000 ? Math.ceil(ms) + 250 : null
}
const assistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number.parseInt(process.env.ASSISTANT_RATE_LIMIT, 10) || 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `assistant:${req.userId}`,
  handler: (_req, res) => res.status(429).json({ error: 'You are asking very quickly. Please wait a minute and try again.' }),
})

app.get('/api/assistant/status', auth, (_req, res) => {
  res.json({ enabled: !!ASSISTANT })
})

app.post('/api/assistant/chat', auth, assistantLimiter, async (req, res) => {
  if (!ASSISTANT) return res.status(503).json({ error: 'The SNARP Guide is not set up on this server yet' })
  const chat = validateChat(req.body?.messages)
  if (chat.error) return res.status(400).json({ error: chat.error })
  const { rows } = await pool.query('SELECT name, role FROM users WHERE id = $1', [req.userId])
  const staff = ['moderator', 'admin'].includes(rows[0]?.role)
  const userTurns = chat.messages.filter((message) => message.role === 'user').slice(-2).map((message) => message.content).join('\n')
  const guide = selectGuide(staff ? ASSISTANT_STAFF_SECTIONS : ASSISTANT_SECTIONS, { question: userTurns, page: req.body?.page })
  const system = systemPrompt({ guide, user: rows[0], page: req.body?.page })
  const controller = new AbortController()
  res.on('close', () => { if (!res.writableEnded) controller.abort() })
  let started = false
  const run = () => streamAnswer({
    config: ASSISTANT,
    system,
    messages: chat.messages,
    signal: controller.signal,
    onText: (text) => {
      if (!started) {
        started = true
        res.status(200).set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      }
      res.write(text)
    },
  })
  try {
    try {
      await run()
    } catch (err) {
      const wait = !started && !controller.signal.aborted ? groqRetryMs(err) : null
      if (!wait) throw err
      await new Promise((resolve) => setTimeout(resolve, wait))
      if (controller.signal.aborted) return
      await run()
    }
    if (!started) res.status(200).type('text/plain').send("Sorry, I couldn't come up with an answer. Please try asking another way.")
    else res.end()
  } catch (err) {
    if (controller.signal.aborted) return
    log('error', 'assistant_failed', { status: err.status ?? null, detail: err.detail ?? err.message })
    if (started) return res.end('\n\n_(The answer was cut off. Please try again.)_')
    const busy = err.status === 429
    res.status(busy ? 429 : 502).json({ error: busy ? 'The guide is busy right now. Please try again in a minute.' : 'The guide could not answer right now. Please try again.' })
  }
})

app.post('/api/views', auth, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : []
  const postIds = [...new Set(items.filter((item) => item?.type === 'post' && isPgId(String(item.id))).map((item) => Number(item.id)))]
  const paperIds = [...new Set(items.filter((item) => item?.type === 'paper' && isPgBigId(String(item.id))).map((item) => String(item.id)))]
  if (postIds.length) {
    await pool.query(
      `INSERT INTO post_views (post_id, user_id)
       SELECT p.id, $2 FROM posts p WHERE p.id = ANY($1::int[]) AND p.user_id <> $2 ON CONFLICT DO NOTHING`,
      [postIds, req.userId],
    )
  }
  if (paperIds.length) {
    await pool.query(
      `INSERT INTO paper_views (paper_id, user_id)
       SELECT p.id, $2 FROM papers p WHERE p.id = ANY($1::bigint[]) AND p.user_id <> $2 AND p.status = 'published' ON CONFLICT DO NOTHING`,
      [paperIds, req.userId],
    )
  }
  res.status(204).end()
})

app.put('/api/posts/:id/like', auth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ error: 'liked must be true or false' })
  const post = await pool.query('SELECT 1 FROM posts WHERE id = $1', [req.params.id])
  if (!post.rows[0]) return res.status(404).json({ error: 'Post not found' })
  if (req.body.liked) {
    await pool.query(`WITH inserted AS (
        INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING post_id, user_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT p.user_id, inserted.user_id, 'like', 'post', p.id, actor.name || ' liked your post'
        FROM inserted JOIN posts p ON p.id = inserted.post_id JOIN users actor ON actor.id = inserted.user_id
        WHERE p.user_id <> inserted.user_id RETURNING id
      ) SELECT post_id FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM likes WHERE post_id = $1 AND user_id = $2', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT count(*)::int AS like_count, EXISTS (
       SELECT 1 FROM likes WHERE post_id = $1 AND user_id = $2
     ) AS liked_by_me FROM likes WHERE post_id = $1`,
    [req.params.id, req.userId]
  )
  res.json(rows[0])
})
const POST_COMMENT_COLUMNS = `c.id, c.post_id, c.user_id, c.parent_id, c.body, c.created_at, c.updated_at,
  u.name AS author_name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS author_role,
  CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS author_avatar_url,
  (SELECT count(*)::int FROM comment_likes cl WHERE cl.comment_id = c.id) AS like_count,
  EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = $2) AS liked_by_me`

app.get('/api/posts/:id/comments', optionalAuth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT ${POST_COMMENT_COLUMNS}
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id = $1 AND ($2::integer IS NOT NULL OR u.blocked_at IS NULL)
       ORDER BY c.created_at DESC, c.id DESC LIMIT 300
     ) recent_comments ORDER BY created_at, id`,
    [req.params.id, req.userId ?? null]
  )
  res.json(rows)
})

// Who liked a post (PR #21), newest first.
app.get('/api/posts/:id/likes', optionalAuth, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  const post = await pool.query('SELECT 1 FROM posts WHERE id = $1', [req.params.id])
  if (!post.rows[0]) return res.status(404).json({ error: 'Post not found' })
  const { rows } = await pool.query(
    `SELECT l.user_id, l.created_at, u.name, CASE WHEN u.role = 'admin' THEN 'author' ELSE u.role END AS role,
       CASE WHEN u.profile_image_id IS NULL THEN NULL ELSE '/api/images/' || u.profile_image_id::text END AS avatar_url
     FROM likes l JOIN users u ON u.id = l.user_id
     WHERE l.post_id = $1 AND u.blocked_at IS NULL
     ORDER BY l.created_at DESC LIMIT 200`,
    [req.params.id]
  )
  res.json(rows)
})

app.post('/api/posts/:id/comments', auth, writeLimiter, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Post not found' })
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
  if (!body || body.length > 2000) return res.status(400).json({ error: 'Comment must be 1-2,000 characters', field: 'body' })
  const rawParent = req.body?.parentId
  if (rawParent != null && !isPgBigId(String(rawParent))) return res.status(400).json({ error: 'parentId must be a comment id', field: 'parentId' })
  let parent = null
  if (rawParent != null) {
    const found = await pool.query('SELECT id, user_id, parent_id FROM comments WHERE id = $1 AND post_id = $2', [String(rawParent), req.params.id])
    if (!found.rows[0]) return res.status(404).json({ error: 'The comment you are replying to was deleted' })
    parent = found.rows[0]
  }
  const parentId = parent ? (parent.parent_id ?? parent.id) : null
  const parentAuthor = parent ? parent.user_id : null
  const { rows } = await pool.query(`WITH inserted AS (
      INSERT INTO comments (post_id, user_id, body, parent_id)
      SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM posts WHERE id = $1)
      RETURNING id, post_id, user_id
    ), notified AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT p.user_id, inserted.user_id, 'comment', 'post', p.id, actor.name || ' commented on your post'
      FROM inserted JOIN posts p ON p.id = inserted.post_id JOIN users actor ON actor.id = inserted.user_id
      WHERE p.user_id <> inserted.user_id AND p.user_id IS DISTINCT FROM $5::int RETURNING id
    ), replied AS (
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT $5::int, inserted.user_id, 'comment_reply', 'post', inserted.post_id, actor.name || ' replied to your comment'
      FROM inserted JOIN users actor ON actor.id = inserted.user_id
      WHERE $5::int IS NOT NULL AND $5::int <> inserted.user_id RETURNING id
    ) SELECT id FROM inserted`, [req.params.id, req.userId, body, parentId, parentAuthor])
  if (!rows[0]) return res.status(404).json({ error: 'Post not found' })
  const comment = await pool.query(`SELECT ${POST_COMMENT_COLUMNS} FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = $1`, [rows[0].id, req.userId])
  watchInBackground(scanContentForModeration({ targetType: 'comment', targetId: rows[0].id, authorId: req.userId, text: body }), 'moderation_scan_failed')
  res.status(201).json(comment.rows[0])
})

app.put('/api/comments/:id/like', auth, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Comment not found' })
  if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ error: 'liked must be true or false' })
  const found = await pool.query('SELECT 1 FROM comments WHERE id = $1', [req.params.id])
  if (!found.rows[0]) return res.status(404).json({ error: 'Comment not found' })
  if (req.body.liked) {
    await pool.query(`WITH inserted AS (
        INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING comment_id, user_id
      ), notified AS (
        INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
        SELECT c.user_id, inserted.user_id, 'comment_like', 'post', c.post_id, actor.name || ' liked your comment'
        FROM inserted JOIN comments c ON c.id = inserted.comment_id JOIN users actor ON actor.id = inserted.user_id
        WHERE c.user_id <> inserted.user_id RETURNING id
      ) SELECT comment_id FROM inserted`, [req.params.id, req.userId])
  } else {
    await pool.query('DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2', [req.params.id, req.userId])
  }
  const { rows } = await pool.query(
    `SELECT count(*)::int AS like_count, EXISTS (SELECT 1 FROM comment_likes WHERE comment_id = $1 AND user_id = $2) AS liked_by_me
     FROM comment_likes WHERE comment_id = $1`,
    [req.params.id, req.userId],
  )
  res.json(rows[0])
})

app.delete('/api/comments/:id', auth, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Comment not found' })
  const { rows } = await pool.query(
    `WITH d AS (
       DELETE FROM comments c USING posts p
       WHERE c.id = $1 AND p.id = c.post_id AND (c.user_id = $2 OR p.user_id = $2 OR $3)
       RETURNING c.id, c.post_id, c.user_id
     ), logged AS (
       INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       SELECT $2, 'comment.remove', 'comment', d.id::text, jsonb_build_object('postId', d.post_id, 'authorId', d.user_id)
       FROM d JOIN posts p ON p.id = d.post_id WHERE d.user_id <> $2 AND p.user_id <> $2
     )
     SELECT count(*)::int AS n FROM d`,
    [req.params.id, req.userId, isModerator(req)]
  )
  if (!rows[0].n) return res.status(404).json({ error: 'Comment not found' })
  res.status(204).end()
})

const evidenceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: EVIDENCE_LIMITS.fileBytes, files: EVIDENCE_LIMITS.files, fields: 20, fieldSize: 16 * 1024 } })
const takeEvidence = (req, res, next) => evidenceUpload.array('evidence', EVIDENCE_LIMITS.files)(req, res, (err) => {
  if (!err) return next()
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Each evidence file must be 5 MB or smaller', field: 'evidence' })
  if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ error: `Attach at most ${EVIDENCE_LIMITS.files} files`, field: 'evidence' })
  return res.status(400).json({ error: 'The report could not be read' })
})
const evidenceName = (name) => String(name ?? 'evidence').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'evidence'

async function submitContentReport(req, res, type) {
  const label = type === 'post' ? 'Post' : 'Reel'
  if (!(type === 'post' ? isPgId(req.params.id) : isPgBigId(req.params.id))) return res.status(404).json({ error: `${label} not found` })
  const { value, problem } = validateReport(req.body)
  if (problem) return sendProblem(res, problem)
  const files = []
  for (const file of req.files ?? []) {
    const kind = evidenceKind(file.buffer, { sniffImage, isPdf })
    if (!kind) return res.status(400).json({ error: 'Evidence files must be images (JPEG, PNG, GIF or WebP) or PDFs', field: 'evidence' })
    files.push({ ...kind, name: evidenceName(file.originalname), size: file.size, data: file.buffer })
  }
  const result = await inTransaction(async (db) => {
    const { rows: [content] } = type === 'post'
      ? await db.query('SELECT id, user_id, left(body, 500) AS excerpt, NULL::text AS preview FROM posts WHERE id = $1', [req.params.id])
      : await db.query('SELECT id, user_id, left(caption, 500) AS excerpt, thumbnail_url AS preview FROM reels WHERE id = $1', [req.params.id])
    if (!content) return fail({ status: 404, error: `${label} not found` })
    if (String(content.user_id) === String(req.userId)) return fail({ status: 403, error: `You cannot report your own ${type}` })
    const { rows: [report] } = await db.query(
      `INSERT INTO reports (content_type, post_id, reel_id, reported_by, reason, category, original_url, post_author_id, post_excerpt, content_preview_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING RETURNING id, status, created_at`,
      [type, type === 'post' ? content.id : null, type === 'reel' ? content.id : null, req.userId, value.description, value.category,
        value.originalUrl, content.user_id, content.excerpt, content.preview])
    if (!report) return fail({ status: 409, error: `You have already reported this ${type}`, code: 'already_reported' })
    for (const url of value.links) {
      await db.query("INSERT INTO report_evidence (report_id, kind, url) VALUES ($1, 'link', $2)", [report.id, url])
    }
    for (const file of files) {
      await db.query("INSERT INTO report_evidence (report_id, kind, file_name, mime, size, data) VALUES ($1, 'file', $2, $3, $4, $5)",
        [report.id, file.name, file.mime, file.size, file.data])
    }
    await notify(db, req.userId, 'report_update', 'report', report.id, `Your report about a ${type} was submitted. Our moderation team will review it.`)
    return { report }
  })
  if (result.problem) return sendProblem(res, result.problem)
  res.status(201).json({ id: String(result.report.id), status: result.report.status, message: 'Your report has been submitted successfully. Our moderation team will review it.' })
}

app.post('/api/posts/:id/report', auth, writeLimiter, takeEvidence, (req, res) => submitContentReport(req, res, 'post'))
app.post('/api/reels/:id/report', auth, writeLimiter, takeEvidence, (req, res) => submitContentReport(req, res, 'reel'))

app.get('/api/reports/mine', auth, async (req, res) => {
  const { page, limit, offset } = pageParams(req.query)
  const [{ rows }, count] = await Promise.all([
    pool.query(
      `SELECT r.id, r.content_type, r.post_id, r.reel_id, r.category, r.status, r.created_at, r.updated_at, r.decided_at,
         r.content_removed_at, coalesce(post.body, reel.caption, r.post_excerpt) AS content_text, owner.name AS reported_user_name,
         (post.id IS NULL AND reel.id IS NULL) AS content_gone
       FROM reports r LEFT JOIN posts post ON post.id = r.post_id LEFT JOIN reels reel ON reel.id = r.reel_id
       LEFT JOIN users owner ON owner.id = r.post_author_id
       WHERE r.reported_by = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT $2 OFFSET $3`,
      [req.userId, limit, offset]),
    pool.query('SELECT count(*)::int AS total FROM reports WHERE reported_by = $1', [req.userId]),
  ])
  res.json({ reports: rows, page, limit, total: count.rows[0].total })
})

const PAPER_REPORT_REASONS = ['duplicate', 'plagiarism', 'other']

function parseOriginal(value, req) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return {}
  if (/^\d{1,12}$/.test(text)) return { paperId: text }
  const local = text.match(/^\/?articles\/(\d{1,12})(?:[/?#].*)?$/i)
  if (local) return { paperId: local[1] }
  let url
  try { url = new URL(text) } catch { return { error: true } }
  if (!['http:', 'https:'].includes(url.protocol) || text.length > 500) return { error: true }
  const ownHosts = [req.get('host'), ...TRUSTED_HOSTS].filter(Boolean).map((h) => h.toLowerCase())
  const article = url.pathname.match(/^\/articles\/(\d{1,12})\/?$/)
  if (article && ownHosts.includes(url.host.toLowerCase())) return { paperId: article[1] }
  return { url: url.toString() }
}

app.post('/api/papers/:id/report', auth, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const reason = req.body?.reason
  if (!PAPER_REPORT_REASONS.includes(reason)) return res.status(400).json({ error: 'Choose why you are reporting this paper', field: 'reason' })
  const details = typeof req.body?.details === 'string' ? req.body.details.trim() : ''
  if (details.length > 1000) return res.status(400).json({ error: 'Details must be 1,000 characters or fewer', field: 'details' })
  const original = parseOriginal(req.body?.original, req)
  if (original.error) return res.status(400).json({ error: 'Paste a SNARP paper link or a web address starting with http', field: 'original' })
  if (reason === 'other' && details.length < 10) return res.status(400).json({ error: 'Tell us what is wrong (at least 10 characters)', field: 'details' })
  if (reason !== 'other' && !original.paperId && !original.url && details.length < 10) {
    return res.status(400).json({ error: 'Link the original paper, or describe where it was published', field: 'original' })
  }
  const { rows: found } = await pool.query("SELECT id, user_id, authors FROM papers WHERE id = $1 AND status = 'published'", [req.params.id])
  const paper = found[0]
  if (!paper) return res.status(404).json({ error: 'Paper not found' })
  const mine = String(paper.user_id) === String(req.userId) || (paper.authors ?? []).some((a) => a.user_id != null && String(a.user_id) === String(req.userId))
  if (mine) return res.status(403).json({ error: 'You cannot report your own paper' })
  if (original.paperId) {
    if (String(original.paperId) === String(paper.id)) return res.status(400).json({ error: 'Link the original paper, not this one', field: 'original' })
    const exists = await pool.query('SELECT 1 FROM papers WHERE id = $1', [original.paperId])
    if (!exists.rowCount) return res.status(400).json({ error: 'That SNARP paper does not exist', field: 'original' })
  }
  const { rows } = await pool.query(
    `INSERT INTO paper_reports (paper_id, reported_by, reason, original_paper_id, original_url, details)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (paper_id, reported_by) DO NOTHING RETURNING id`,
    [paper.id, req.userId, reason, original.paperId ?? null, original.url ?? null, details],
  )
  if (!rows[0]) return res.status(409).json({ error: 'You have already reported this paper' })
  res.status(201).json({ id: rows[0].id, status: 'pending' })
})

app.get('/api/admin/paper-reports', auth, deskOnly('reports.manage'), async (req, res) => {
  const status = String(req.query.status ?? 'pending')
  if (!['pending', 'reviewed', 'dismissed'].includes(status)) return res.status(400).json({ error: 'Status must be pending, reviewed, or dismissed' })
  const { page, limit, offset } = pageParams(req.query)
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT r.id, r.reason, r.details, r.original_url, r.status, r.created_at, r.decided_at,
        r.paper_id, p.title AS paper_title, p.status AS paper_status, p.created_at AS paper_created_at, ps.name AS paper_submitter,
        r.original_paper_id, o.title AS original_title, o.status AS original_status, o.created_at AS original_created_at, os.name AS original_submitter,
        r.reported_by, reporter.name AS reporter_name, decider.name AS decided_by_name,
        pf.signature AS paper_signature, ofp.signature AS original_signature,
        (SELECT json_build_object('id', m.id, 'title', m.title, 'score', x.score::float) FROM (
           SELECT other_id AS id, score FROM paper_similarities WHERE paper_id = r.paper_id
           UNION ALL SELECT paper_id, score FROM paper_similarities WHERE other_id = r.paper_id) x
         JOIN papers m ON m.id = x.id ORDER BY x.score DESC LIMIT 1) AS closest_match,
        (SELECT count(*)::int FROM paper_reports other WHERE other.paper_id = r.paper_id) AS report_count
      FROM paper_reports r
      JOIN papers p ON p.id = r.paper_id JOIN users ps ON ps.id = p.user_id
      JOIN users reporter ON reporter.id = r.reported_by
      LEFT JOIN papers o ON o.id = r.original_paper_id LEFT JOIN users os ON os.id = o.user_id
      LEFT JOIN users decider ON decider.id = r.decided_by
      LEFT JOIN paper_fingerprints pf ON pf.paper_id = r.paper_id
      LEFT JOIN paper_fingerprints ofp ON ofp.paper_id = r.original_paper_id
      WHERE r.status = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT $2 OFFSET $3`, [status, limit, offset]),
    pool.query('SELECT count(*)::int AS total FROM paper_reports WHERE status = $1', [status]),
  ])
  const reports = rows.map(({ paper_signature: a, original_signature: b, ...row }) => ({
    ...row,
    original_score: a && b ? signatureSimilarity(a, b) : null,
  }))
  res.json({ reports, page, limit, total: countResult.rows[0].total })
})

app.patch('/api/admin/paper-reports/:id/:decision', auth, deskOnly('reports.manage'), async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Report not found' })
  const decision = req.params.decision
  if (!['reviewed', 'dismissed'].includes(decision)) return res.status(400).json({ error: 'Decision must be reviewed or dismissed' })
  const { rows } = await pool.query(`
    WITH changed AS (
      UPDATE paper_reports SET status = $2, decided_by = $3, decided_at = now()
      WHERE id = $1 AND status = 'pending' RETURNING id, status, paper_id
    ), logged AS (
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      SELECT $3, 'paper_report.' || $2, 'paper', paper_id::text, jsonb_build_object('reportId', id) FROM changed RETURNING id
    )
    SELECT changed.id, changed.status FROM changed`, [req.params.id, decision, req.userId])
  if (!rows[0]) {
    const exists = await pool.query('SELECT 1 FROM paper_reports WHERE id = $1', [req.params.id])
    return res.status(exists.rowCount ? 409 : 404).json({ error: exists.rowCount ? 'Report has already been decided' : 'Report not found' })
  }
  res.json(rows[0])
})

const analyseLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `analyse:${req.userId}`,
  handler: (_req, res) => res.status(429).json({ error: 'Too many PDFs analysed. Wait a minute and try again.' }),
})

app.post('/api/papers/analyze', auth, requireAuthor, analyseLimiter, paperUpload.single('pdf'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a PDF to analyse', field: 'pdf' })
  if (!isPdf(req.file.buffer)) return res.status(400).json({ error: 'The selected file is not a valid PDF', field: 'pdf' })
  try {
    res.json(await analysePdf(req.file.buffer))
  } catch (err) {
    if (err.code === 'busy') return res.status(503).json({ error: 'The server is reading other PDFs. Try again in a few seconds.' })
    log('warn', 'pdf_analysis_failed', { reason: err.code ?? 'error', message: err.message })
    const message = err.code === 'timeout'
      ? 'This PDF took too long to read. Fill in the details by hand.'
      : 'We could not read this PDF. It may be damaged or protected; fill in the details by hand.'
    res.status(422).json({ error: message })
  }
})

const fieldError = (message, field) => Object.assign(new Error(message), { field })

async function resolveAuthors(submitterId, authors) {
  const [first, ...rest] = authors
  if (String(first?.user_id) !== String(submitterId)) throw fieldError('You must be the first author of your paper', 'authors')
  const ids = rest.map((a) => a.user_id)
  if (ids.some((id) => !id)) throw fieldError('Co-authors must be chosen from your friends on SNARP', 'authors')
  if (new Set(ids.map(String)).size !== ids.length || ids.some((id) => String(id) === String(submitterId))) {
    throw fieldError('Each co-author can be added only once', 'authors')
  }
  const { rows } = await pool.query(
    `SELECT u.id, u.name FROM users u
     WHERE u.id = $1 OR (u.id = ANY($2::int[])
       AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followee_id = u.id)
       AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_id = $1))`,
    [submitterId, ids]
  )
  const names = new Map(rows.map((r) => [String(r.id), r.name]))
  if (ids.some((id) => !names.has(String(id)))) {
    throw fieldError('Only friends can be co-authors: people you follow who also follow you back', 'authors')
  }
  return authors.map((a) => ({ user_id: Number(a.user_id), name: names.get(String(a.user_id)), affiliation: a.affiliation }))
}

app.post('/api/papers/submit', auth, requireAuthor, writeLimiter, paperUpload.single('pdf'), async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || null
  if (idempotencyKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return res.status(400).json({ error: 'Invalid Idempotency-Key' })
  }

  let paper
  try {
    paper = validatePaperSubmission(req.body ?? {}, req.file, MAX_PDF_BYTES)
    paper.authors = await resolveAuthors(req.userId, paper.authors)
  } catch (err) {
    if (err.field) return res.status(400).json({ error: err.message, field: err.field })
    throw err
  }

  // Duplicate detection: the same PDF file, the same text (normalized) or the same DOI cannot be submitted twice.
  const fHash = fileHash(paper.pdfData)
  let cHash = null
  let pdfText = ''
  try {
    pdfText = await extractPdfText(paper.pdfData)
    cHash = contentHash(pdfText)
  } catch {
    return res.status(400).json({ error: 'The uploaded PDF is corrupted, password-protected, or unreadable.', field: 'pdf' })
  }
  const duplicate = { status: 409, body: { code: 'DUPLICATE_PAPER', error: 'This research paper has already been submitted to SNARP.', message: 'This research paper has already been submitted to SNARP.' } }
  const dupCheck = await checkDuplicate(pool, { fileHash: fHash, contentHash: cHash, doi: normalizeDoi(paper.doi) })
  if (dupCheck.isDuplicate) return res.status(duplicate.status).json(duplicate.body)

  let inserted
  try {
    inserted = await pool.query(
      `INSERT INTO papers
         (user_id, title, abstract, doi, domain, tags, authors, pdf_data, pdf_filename,
          pdf_content_type, pdf_size, additional_notes, idempotency_key, status, file_hash, content_hash, publication_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'application/pdf', $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (user_id, idempotency_key) DO NOTHING
       RETURNING id, title, status, created_at`,
      [
        req.userId,
        paper.title,
        paper.abstract,
        paper.doi,
        paper.domain,
        paper.tags,
        JSON.stringify(paper.authors),
        paper.pdfData,
        paper.filename,
        paper.pdfSize,
        paper.additionalNotes,
        idempotencyKey,
        paper.authors.length > 1 ? 'coauthor_check' : 'pending',
        fHash,
        cHash,
        paper.publicationDate,
      ]
    )
  } catch (err) {
    // A concurrent upload of the same paper hits the unique fingerprint indexes.
    if (err.code === '23505' && ['papers_file_hash_uniq', 'papers_content_hash_uniq', 'papers_doi_uniq'].includes(err.constraint)) {
      return res.status(duplicate.status).json(duplicate.body)
    }
    throw err
  }

  let result = inserted.rows[0]
  let statusCode = 201
  if (result) {
    watchInBackground(saveFingerprint(pool, result.id, pdfText), 'paper_fingerprint_failed')
    watchInBackground(scanContentForModeration({
      targetType: 'paper',
      targetId: result.id,
      authorId: req.userId,
      title: paper.title,
      text: paper.abstract,
      doi: paper.doi,
    }), 'moderation_scan_failed')
  }
  if (!result && idempotencyKey) {
    const existing = await pool.query(
      'SELECT id, title, status, created_at FROM papers WHERE user_id = $1 AND idempotency_key = $2',
      [req.userId, idempotencyKey]
    )
    result = existing.rows[0]
    statusCode = 200
  }
  if (!result) throw new Error('Paper submission could not be confirmed')

  if (statusCode === 201 && paper.authors.length > 1) {
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
       SELECT coauthor, $1::int, 'coauthor', 'paper', $4::bigint, $2::text FROM unnest($3::int[]) AS coauthor`,
      [req.userId, `${paper.authors[0].name} added you as a co-author on "${paper.title.slice(0, 300)}". Check the PDF and approve it.`, paper.authors.slice(1).map((a) => a.user_id), result.id]
    ).catch((err) => log('error', 'coauthor_notify_failed', { paperId: result.id, code: err.code }))
  }

  res.status(statusCode).json({ id: result.id, title: result.title, status: result.status, submittedAt: result.created_at })
})

const likePattern = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`
const pageParams = (query, { max = 50, fallback = 20 } = {}) => {
  const page = Math.max(1, Math.min(10000, Number.parseInt(query.page, 10) || 1))
  const limit = Math.max(1, Math.min(max, Number.parseInt(query.limit, 10) || fallback))
  return { page, limit, offset: (page - 1) * limit }
}
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max + 1) : '')
const avatarUrl = (imageId) => (imageId ? `/api/images/${imageId}` : null)

async function inTransaction(work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query(result?.rollback ? 'ROLLBACK' : 'COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}
const fail = (problem) => ({ rollback: true, problem })
const sendProblem = (res, problem) => res.status(problem.status).json({ error: problem.error, ...(problem.field && { field: problem.field }), ...(problem.code && { code: problem.code }) })

const audit = (db, actorId, action, targetType, targetId, details = {}) => db.query(
  'INSERT INTO audit_logs (actor_id, action, target_type, target_id, details) VALUES ($1, $2, $3, $4::text, $5::jsonb)',
  [actorId, action, targetType, String(targetId), JSON.stringify(details)]
)

const notifyPaperAuthors = (db, paper, text, { includeCoauthors = true } = {}) => db.query(
  `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
   SELECT DISTINCT recipient, NULL::int, 'paper_review', 'paper', $1::bigint, $2::text
   FROM (SELECT $3::int AS recipient
     UNION SELECT (a->>'user_id')::int FROM jsonb_array_elements($4::jsonb) AS a WHERE $5::boolean AND a ? 'user_id') r
   WHERE recipient IS NOT NULL`,
  [paper.id, text.slice(0, 500), paper.user_id, JSON.stringify(paper.authors ?? []), includeCoauthors]
)

const PAPER_LIST_COLUMNS = `p.id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.status, p.user_id,
  p.created_at, p.updated_at, p.reviewed_at, p.published_at, p.review_started_at, p.rejection_reason, p.round, p.resubmitted_at,
  p.reviewed_by, p.assigned_to, submitter.name AS submitter_name, reviewer.name AS reviewer_name, assignee.name AS assignee_name,
  (SELECT count(*)::int FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round) AS review_count,
  (SELECT round(avg(r.overall_rating), 1)::float FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round) AS avg_rating,
  (SELECT max(ps.score)::float FROM paper_similarities ps WHERE ps.paper_id = p.id OR ps.other_id = p.id) AS similar_score`
const PAPER_LIST_FROM = `FROM papers p JOIN users submitter ON submitter.id = p.user_id
  LEFT JOIN users reviewer ON reviewer.id = p.reviewed_by LEFT JOIN users assignee ON assignee.id = p.assigned_to`
const NOT_OWN_PAPER = (param) => `p.user_id <> ${param} AND NOT p.authors @> jsonb_build_array(jsonb_build_object('user_id', ${param}::int))`
const MODERATOR_VIEWS = ['queue', 'pending', 'under_review', 'mine', 'reviewed_by_me']
const ADMIN_VIEWS = ['all', ...PAPER_STATUSES, ...MODERATOR_VIEWS]

async function listPapers(req, { admin }) {
  const view = String(req.query.status ?? (admin ? 'all' : 'queue'))
  if (!(admin ? ADMIN_VIEWS : MODERATOR_VIEWS).includes(view)) {
    return { problem: { status: 400, error: `Status must be one of: ${(admin ? ADMIN_VIEWS : MODERATOR_VIEWS).join(', ')}` } }
  }
  const { page, limit, offset } = pageParams(req.query)
  const values = [req.userId]
  const conditions = []
  if (view === 'queue') conditions.push("p.status IN ('pending', 'under_review')")
  else if (view === 'mine') conditions.push("p.status = 'under_review' AND p.assigned_to = $1")
  else if (view === 'reviewed_by_me') {
    conditions.push("EXISTS (SELECT 1 FROM paper_reviews pr WHERE pr.paper_id = p.id AND pr.reviewer_id = $1 AND pr.decision IN ('approved', 'rejected', 'revision_requested'))")
  } else if (view !== 'all') {
    values.push(view)
    conditions.push(`p.status = $${values.length}`)
  }
  if (!admin && view !== 'reviewed_by_me') conditions.push(NOT_OWN_PAPER('$1'))
  const q = cleanText(req.query.q, 100)
  if (q) {
    values.push(likePattern(q))
    conditions.push(`(p.title ILIKE $${values.length} OR p.domain ILIKE $${values.length} OR submitter.name ILIKE $${values.length} OR array_to_string(p.tags, ' ') ILIKE $${values.length})`)
  }
  const domain = cleanText(req.query.domain, 120)
  if (domain) {
    values.push(domain)
    conditions.push(`lower(p.domain) = lower($${values.length})`)
  }
  const where = conditions.length ? conditions.join(' AND ') : 'TRUE'
  const usesActor = where.includes('$1')
  const params = usesActor ? values : values.slice(1)
  const sql = usesActor ? where : where.replace(/\$(\d+)/g, (_m, n) => `$${Number(n) - 1}`)
  const order = ['queue', 'pending', 'under_review', 'mine'].includes(view)
    ? 'COALESCE(p.resubmitted_at, p.created_at) ASC, p.id ASC'
    : 'COALESCE(p.published_at, p.reviewed_at, p.resubmitted_at, p.created_at) DESC, p.id DESC'
  const [{ rows }, count] = await Promise.all([
    pool.query(`SELECT ${PAPER_LIST_COLUMNS} ${PAPER_LIST_FROM} WHERE ${sql} ORDER BY ${order}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, limit, offset]),
    pool.query(`SELECT count(*)::int AS total ${PAPER_LIST_FROM} WHERE ${sql}`, params),
  ])
  return { papers: rows, page, limit, total: count.rows[0].total, view }
}

async function loadModerationPaper(id, req) {
  const admin = isSuperAdmin(req)
  const { rows } = await pool.query(`
    SELECT p.id, p.user_id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.pdf_filename, p.pdf_size,
      p.additional_notes, p.status, p.rejection_reason, p.revision_note, p.round, p.draft, p.created_at, p.updated_at,
      p.resubmitted_at, p.reviewed_at, p.reviewed_by, p.review_started_at, p.assigned_to, p.published_at,
      submitter.name AS submitter_name, submitter.email AS submitter_email, reviewer.name AS reviewer_name,
      assignee.name AS assignee_name, publisher.name AS publisher_name
    FROM papers p JOIN users submitter ON submitter.id = p.user_id
    LEFT JOIN users reviewer ON reviewer.id = p.reviewed_by
    LEFT JOIN users assignee ON assignee.id = p.assigned_to
    LEFT JOIN users publisher ON publisher.id = p.published_by
    WHERE p.id = $1`, [id])
  const paper = rows[0]
  if (!paper) return null
  const [{ rows: history }, { rows: notes }, { rows: reviews }, { rows: similar }] = await Promise.all([
    pool.query(`SELECT pr.id, pr.decision, pr.comment, pr.round, pr.created_at, pr.reviewer_id AS actor_id,
        u.name AS actor_name, u.role AS actor_role
      FROM paper_reviews pr LEFT JOIN users u ON u.id = pr.reviewer_id
      WHERE pr.paper_id = $1 ORDER BY pr.created_at DESC, pr.id DESC`, [id]),
    pool.query(`SELECT n.id, n.body, n.created_at, n.author_id, u.name AS author_name
      FROM paper_notes n LEFT JOIN users u ON u.id = n.author_id
      WHERE n.paper_id = $1 ORDER BY n.created_at, n.id`, [id]),
    pool.query(`${REVIEW_SELECT} WHERE r.paper_id = $1 AND r.round = $2 ORDER BY r.created_at, r.id`, [id, paper.round]),
    pool.query(`SELECT o.id, o.title, o.status, o.created_at, s.score::float AS score, u.name AS submitter_name, o.user_id = $2 AS same_submitter
      FROM (SELECT id, max(score) AS score FROM (
              SELECT other_id AS id, score FROM paper_similarities WHERE paper_id = $1
              UNION ALL SELECT paper_id, score FROM paper_similarities WHERE other_id = $1) both_ways GROUP BY id) s
      JOIN papers o ON o.id = s.id JOIN users u ON u.id = o.user_id
      ORDER BY s.score DESC, o.id LIMIT 5`, [id, paper.user_id]),
  ])
  const own = String(paper.user_id) === String(req.userId) || (paper.authors ?? []).some((a) => String(a.user_id) === String(req.userId))
  const allowed = (action) => !moderationProblem({ paper, actorId: req.userId, actorRole: req.userRole, action })
  const conflicted = own && !admin
  return {
    ...paper,
    submitter_email: admin ? paper.submitter_email : undefined,
    is_own: own,
    history,
    notes: conflicted ? [] : notes,
    peer_reviews: conflicted ? anonymise(reviews) : reviews,
    peer_summary: roundSummary(reviews),
    similar,
    actions: {
      start_review: allowed('start_review'),
      release: allowed('release'),
      approve: allowed('approve'),
      reject: allowed('reject'),
      request_revision: allowed('request_revision'),
      override: admin,
      note: !own,
    },
  }
}

const MODERATION_ACTIONS = {
  start_review: { decision: 'under_review', audit: 'paper.review_started', textField: null },
  release: { decision: 'released', audit: 'paper.review_released', textField: null },
  approve: { decision: 'approved', audit: 'paper.approved', textField: 'comment', min: 0, max: 2000 },
  reject: { decision: 'rejected', audit: 'paper.rejected', textField: 'reason', min: 5, max: 2000, label: 'Rejection reason' },
  request_revision: { decision: 'revision_requested', audit: 'paper.revision_requested', textField: 'note', min: 10, max: 5000, label: 'Requested changes' },
}

async function moderatePaper(req, res, action) {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const rule = MODERATION_ACTIONS[action]
  const text = rule.textField ? cleanText(req.body?.[rule.textField], rule.max) : ''
  if (rule.textField && (text.length < rule.min || text.length > rule.max)) {
    return res.status(400).json({
      error: rule.min ? `${rule.label} must be ${rule.min} to ${rule.max.toLocaleString('en-US')} characters` : `Comment must be at most ${rule.max.toLocaleString('en-US')} characters`,
      field: rule.textField,
    })
  }
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, user_id, title, status, round, authors, assigned_to FROM papers WHERE id = $1 FOR UPDATE', [req.params.id])
    const paper = rows[0]
    const problem = moderationProblem({ paper, actorId: req.userId, actorRole: req.userRole, action })
    if (problem) return fail(problem)
    const to = nextStatus(paper.status, action)
    const updates = {
      start_review: ['assigned_to = $2, review_started_at = now()', [paper.id, req.userId]],
      release: ['assigned_to = NULL, review_started_at = NULL', [paper.id]],
      approve: ['reviewed_by = $2, reviewed_at = now(), rejection_reason = NULL', [paper.id, req.userId]],
      reject: ['reviewed_by = $2, reviewed_at = now(), rejection_reason = $3', [paper.id, req.userId, text]],
      request_revision: ['reviewed_by = $2, reviewed_at = now(), revision_note = $3', [paper.id, req.userId, text]],
    }
    const [set, values] = updates[action]
    await db.query(`UPDATE papers SET status = '${to}', ${set}, updated_at = now() WHERE id = $1`, values)
    await db.query(
      'INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, $3, $4, $5)',
      [paper.id, req.userId, rule.decision, text, paper.round]
    )
    await audit(db, req.userId, rule.audit, 'paper', paper.id, {
      from: paper.status, to, round: paper.round, ...(text && { [rule.textField]: text.slice(0, 500) }),
    })
    const title = paper.title.slice(0, 200)
    if (action === 'start_review') await notifyPaperAuthors(db, paper, `A moderator started verifying "${title}"`, { includeCoauthors: false })
    if (action === 'approve') await notifyPaperAuthors(db, paper, `"${title}" was approved by a moderator. The main author can now publish it from My submissions.`)
    if (action === 'reject') await notifyPaperAuthors(db, paper, `"${title}" was rejected by a moderator: ${text.slice(0, 200)}`)
    if (action === 'request_revision') await notifyPaperAuthors(db, paper, `Changes requested on your paper "${title}"`)
    return { paper }
  })
  if (result.problem) return sendProblem(res, result.problem)
  res.json(await loadModerationPaper(result.paper.id, req))
}

async function moderatorActivity(userId) {
  const [{ rows: counts }, { rows: recent }] = await Promise.all([
    pool.query(`SELECT
        count(*) FILTER (WHERE decision = 'approved')::int AS approved,
        count(*) FILTER (WHERE decision = 'rejected')::int AS rejected,
        count(*) FILTER (WHERE decision = 'revision_requested')::int AS revision_requested,
        count(*) FILTER (WHERE decision = 'under_review')::int AS reviews_started,
        count(*) FILTER (WHERE decision IN ('approved', 'rejected', 'revision_requested') AND created_at > now() - interval '30 days')::int AS decisions_30d,
        max(created_at) AS last_action_at,
        (SELECT count(*)::int FROM papers WHERE assigned_to = $1 AND status = 'under_review') AS in_progress
      FROM paper_reviews WHERE reviewer_id = $1
        AND decision IN ('approved', 'rejected', 'revision_requested', 'under_review', 'released')`, [userId]),
    pool.query(`SELECT pr.id, pr.decision, pr.comment, pr.round, pr.created_at, p.id AS paper_id, p.title, p.status, p.domain
      FROM paper_reviews pr JOIN papers p ON p.id = pr.paper_id
      WHERE pr.reviewer_id = $1 AND pr.decision IN ('approved', 'rejected', 'revision_requested', 'under_review', 'released')
      ORDER BY pr.created_at DESC, pr.id DESC LIMIT 30`, [userId]),
  ])
  return { ...counts[0], recent }
}

app.get('/api/moderation/summary', auth, requireModerator, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT
      count(*) FILTER (WHERE status = 'pending' AND ${NOT_OWN_PAPER('$1')})::int AS pending,
      count(*) FILTER (WHERE status = 'under_review')::int AS under_review,
      count(*) FILTER (WHERE status = 'under_review' AND assigned_to = $1)::int AS mine,
      count(*) FILTER (WHERE status = 'revision_requested')::int AS revision_requested,
      count(*) FILTER (WHERE status = 'approved')::int AS approved,
      (SELECT count(*)::int FROM paper_reviews WHERE reviewer_id = $1 AND decision IN ('approved', 'rejected', 'revision_requested')) AS my_decisions,
      (SELECT count(*)::int FROM reports WHERE status IN ('pending', 'under_review')) AS post_reports,
      (SELECT count(*)::int FROM moderation_flags WHERE status = 'pending') AS auto_flags
    FROM papers p`, [req.userId])
  res.json(rows[0])
})

app.get('/api/moderation/activity', auth, requireModerator, async (req, res) => {
  res.json(await moderatorActivity(req.userId))
})

app.get('/api/moderation/papers', auth, requireModerator, async (req, res) => {
  const result = await listPapers(req, { admin: false })
  if (result.problem) return sendProblem(res, result.problem)
  res.json(result)
})

app.get('/api/moderation/papers/:id', auth, requireModerator, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const paper = await loadModerationPaper(req.params.id, req)
  if (!paper) return res.status(404).json({ error: 'Paper not found' })
  res.json(paper)
})

app.patch('/api/moderation/papers/:id/start-review', auth, requireModerator, writeLimiter, (req, res) => moderatePaper(req, res, 'start_review'))
app.patch('/api/moderation/papers/:id/release', auth, requireModerator, writeLimiter, (req, res) => moderatePaper(req, res, 'release'))
app.patch('/api/moderation/papers/:id/approve', auth, requireModerator, writeLimiter, (req, res) => moderatePaper(req, res, 'approve'))
app.patch('/api/moderation/papers/:id/reject', auth, requireModerator, writeLimiter, (req, res) => moderatePaper(req, res, 'reject'))
app.patch('/api/moderation/papers/:id/request-revision', auth, requireModerator, writeLimiter, (req, res) => moderatePaper(req, res, 'request_revision'))

app.post('/api/moderation/papers/:id/notes', auth, requireModerator, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const body = cleanText(req.body?.body, 2000)
  if (!body || body.length > 2000) return res.status(400).json({ error: 'Note must be 1 to 2,000 characters', field: 'body' })
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, user_id, authors FROM papers WHERE id = $1', [req.params.id])
    const paper = rows[0]
    if (!paper) return fail({ status: 404, error: 'Paper not found' })
    if (String(paper.user_id) === String(req.userId) || (paper.authors ?? []).some((a) => String(a.user_id) === String(req.userId))) {
      return fail({ status: 403, error: 'You cannot add review notes to your own paper' })
    }
    const { rows: inserted } = await db.query(
      'INSERT INTO paper_notes (paper_id, author_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at, author_id',
      [paper.id, req.userId, body]
    )
    await audit(db, req.userId, 'paper.note_added', 'paper', paper.id, { noteId: inserted[0].id })
    return { note: inserted[0] }
  })
  if (result.problem) return sendProblem(res, result.problem)
  const { rows } = await pool.query('SELECT name FROM users WHERE id = $1', [req.userId])
  res.status(201).json({ ...result.note, author_name: rows[0]?.name ?? null })
})

const reportModerator = (req, res, next) => requirePermission('posts.moderate', 'Moderator or Super Admin access required')(req, res, () => (
  req.userRole === 'admin' ? requireTwoStep(req, res, next) : next()
))

const CASE_VERIFIED = (userExpr) => `(SELECT count(DISTINCT v.reported_by)::int FROM reports v
  WHERE v.post_author_id = ${userExpr} AND v.verified_at IS NOT NULL AND v.status IN ('verified', 'resolved')
    AND v.verified_at > coalesce((SELECT max(s.restored_at) FROM account_suspensions s WHERE s.user_id = ${userExpr}), '-infinity'::timestamptz))`

const REPORT_SELECT = `SELECT r.id, r.content_type, r.post_id, r.reel_id, r.category, r.reason AS description, r.original_url, r.status,
    r.created_at, r.updated_at, r.review_started_at, r.verified_at, r.decided_at, r.decision_note, r.content_removed_at, r.author_message,
    r.reported_by, reporter.name AS reporter_name, reporter.email AS reporter_email,
    r.post_author_id AS reported_user_id, owner.name AS reported_user_name, owner.email AS reported_user_email,
    owner.role AS reported_user_role, owner.blocked_at AS reported_user_blocked_at,
    coalesce(post.body, reel.caption, r.post_excerpt) AS content_text, post.image_id AS content_image_id,
    coalesce(reel.thumbnail_url, r.content_preview_url) AS content_preview_url, reel.video_url AS content_video_url,
    (post.id IS NULL AND reel.id IS NULL) AS content_gone,
    reviewer.name AS reviewer_name, decider.name AS decided_by_name,
    (SELECT count(*)::int FROM reports o WHERE o.post_id = r.post_id OR o.reel_id = r.reel_id) AS report_count,
    CASE WHEN r.post_author_id IS NULL THEN 0 ELSE ${CASE_VERIFIED('r.post_author_id')} END AS owner_verified_reports,
    (SELECT count(*)::int FROM user_warnings w WHERE w.user_id = r.post_author_id) AS owner_warnings,
    EXISTS (SELECT 1 FROM user_warnings w WHERE w.report_id = r.id) AS warned,
    coalesce((SELECT json_agg(json_build_object('id', e.id::text, 'kind', e.kind, 'url', e.url, 'file_name', e.file_name, 'mime', e.mime, 'size', e.size) ORDER BY e.id)
      FROM report_evidence e WHERE e.report_id = r.id), '[]'::json) AS evidence
  FROM reports r
  JOIN users reporter ON reporter.id = r.reported_by
  LEFT JOIN users owner ON owner.id = r.post_author_id
  LEFT JOIN posts post ON post.id = r.post_id
  LEFT JOIN reels reel ON reel.id = r.reel_id
  LEFT JOIN users reviewer ON reviewer.id = r.reviewer_id
  LEFT JOIN users decider ON decider.id = r.decided_by`

app.get('/api/moderation/reports/summary', auth, reportModerator, async (_req, res) => {
  const [{ rows: [counts] }, { rows: flagged }] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status = 'pending')::int AS pending,
        count(*) FILTER (WHERE status = 'under_review')::int AS under_review,
        count(*) FILTER (WHERE verified_at IS NOT NULL)::int AS verified,
        count(*) FILTER (WHERE status = 'rejected')::int AS rejected,
        count(*) FILTER (WHERE status = 'resolved')::int AS resolved,
        (SELECT count(*)::int FROM users WHERE blocked_kind = 'copyright' AND blocked_at IS NOT NULL) AS suspended
      FROM reports`),
    pool.query(`SELECT * FROM (
        SELECT u.id, u.name, u.email, u.role, u.blocked_at, ${CASE_VERIFIED('u.id')} AS verified_reports,
          (SELECT count(*)::int FROM user_warnings w WHERE w.user_id = u.id) AS warnings
        FROM users u WHERE EXISTS (SELECT 1 FROM reports x WHERE x.post_author_id = u.id AND x.verified_at IS NOT NULL)
      ) f WHERE verified_reports >= 2 ORDER BY verified_reports DESC, name LIMIT 20`),
  ])
  res.json({ ...counts, flagged_accounts: flagged.length, flagged, threshold: SUSPENSION_THRESHOLD })
})

app.get('/api/moderation/reports', auth, reportModerator, async (req, res) => {
  const status = String(req.query.status ?? 'pending')
  if (![...REPORT_STATUSES, 'all'].includes(status)) return res.status(400).json({ error: 'Unknown report status' })
  const type = String(req.query.type ?? 'all')
  if (!['all', 'post', 'reel'].includes(type)) return res.status(400).json({ error: 'Type must be all, post or reel' })
  const userId = req.query.user == null ? null : String(req.query.user)
  if (userId !== null && !isPgId(userId)) return res.status(400).json({ error: 'Unknown user' })
  const { page, limit, offset } = pageParams(req.query)
  const where = `WHERE ($1 = 'all' OR r.status = $1) AND ($2 = 'all' OR r.content_type = $2) AND ($3::int IS NULL OR r.post_author_id = $3)`
  const [{ rows }, count] = await Promise.all([
    pool.query(`${REPORT_SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT $4 OFFSET $5`, [status, type, userId, limit, offset]),
    pool.query(`SELECT count(*)::int AS total FROM reports r ${where}`, [status, type, userId]),
  ])
  res.json({ reports: rows, page, limit, total: count.rows[0].total })
})

app.get('/api/moderation/report-evidence/:id', auth, reportModerator, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Evidence not found' })
  const { rows: [file] } = await pool.query("SELECT file_name, mime, data FROM report_evidence WHERE id = $1 AND kind = 'file'", [req.params.id])
  if (!file) return res.status(404).json({ error: 'Evidence not found' })
  res.set({
    'Content-Type': file.mime,
    'Content-Disposition': `inline; filename="${file.file_name.replace(/"/g, '')}"`,
    'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })
  res.send(file.data)
})

const STATUS_TEXT = {
  review: 'A moderator is now reviewing your report.',
  verify: 'Your report was verified. Thank you for helping protect original work on SNARP.',
  reject: 'Your report was reviewed and rejected. The content did not break our copyright and content ownership policies.',
  remove: 'Your report was verified and the content has been removed.',
}
const REPORT_AUDIT_ACTION = { review: 'report.review_started', verify: 'report.verified', reject: 'report.rejected', remove: 'report.content_removed', warn: 'report.warning_issued' }
const STANDALONE_WARNING = 'You have received an official warning because your content was reported and found to break our copyright and content ownership policies. Repeated violations may result in permanent account suspension.'

app.post('/api/moderation/reports/:id/:action', auth, reportModerator, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Report not found' })
  const action = req.params.action
  if (!reportAction(action)) return res.status(404).json({ error: 'Unknown report action' })
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
  if (note.length > 1000) return res.status(400).json({ error: 'Keep the note under 1,000 characters', field: 'note' })
  const { rows: [peek] } = await pool.query('SELECT post_author_id FROM reports WHERE id = $1', [req.params.id])
  if (!peek) return res.status(404).json({ error: 'Report not found' })
  let reelFile = null
  const result = await inTransaction(async (db) => {
    if (peek.post_author_id) await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [peek.post_author_id])
    const { rows: [report] } = await db.query(
      `SELECT r.*, u.role AS owner_role, u.name AS owner_name, u.email AS owner_email
       FROM reports r LEFT JOIN users u ON u.id = r.post_author_id WHERE r.id = $1 FOR UPDATE OF r`, [req.params.id])
    const problem = reportActionProblem({ report, action, actorId: req.userId, actorRole: req.userRole, ownerRole: report?.owner_role })
    if (problem) return fail(problem)
    const contentId = report.content_type === 'post' ? report.post_id : report.reel_id
    let removed = false
    let suspension = { suspended: false }
    if (action === 'review') {
      await db.query("UPDATE reports SET status = 'under_review', reviewer_id = $2, review_started_at = now(), updated_at = now() WHERE id = $1", [report.id, req.userId])
    } else if (action === 'verify' || action === 'reject') {
      await db.query(
        `UPDATE reports SET status = $2::varchar, verified_at = CASE WHEN $2::text = 'verified' THEN now() ELSE NULL END, decided_by = $3, decided_at = now(),
           decision_note = nullif($4::text, ''), reviewer_id = coalesce(reviewer_id, $3), updated_at = now() WHERE id = $1`,
        [report.id, action === 'verify' ? 'verified' : 'rejected', req.userId, note])
    } else if (action === 'remove') {
      if (!contentId) return fail({ status: 409, error: `This ${report.content_type} was already deleted` })
      if (report.content_type === 'post') {
        const { rows: [post] } = await db.query('DELETE FROM posts WHERE id = $1 RETURNING image_id', [contentId])
        if (post?.image_id) await db.query('DELETE FROM images WHERE id = $1', [post.image_id])
      } else {
        const { rows: [reel] } = await db.query('DELETE FROM reels WHERE id = $1 RETURNING file_id, cover_image_id', [contentId])
        if (reel?.cover_image_id) await db.query('DELETE FROM images WHERE id = $1', [reel.cover_image_id])
        reelFile = reel?.file_id ?? null
      }
      removed = true
      await db.query(
        `UPDATE reports SET status = 'resolved', verified_at = coalesce(verified_at, now()), content_removed_at = now(), post_removed = true,
           author_message = nullif($3::text, ''), decided_by = $2, decided_at = now(), reviewer_id = coalesce(reviewer_id, $2), updated_at = now() WHERE id = $1`,
        [report.id, req.userId, note])
      const message = note ? `${WARNING_MESSAGE}\n\nModerator note: ${note}` : WARNING_MESSAGE
      await db.query(
        `INSERT INTO user_warnings (user_id, report_id, issued_by, content_type, content_id, content_removed, message) VALUES ($1, $2, $3, $4, $5, true, $6)`,
        [report.post_author_id, report.id, req.userId, report.content_type, contentId, message])
      await notify(db, report.post_author_id, 'content_warning', 'report', report.id, WARNING_MESSAGE)
    } else if (action === 'warn') {
      if (!report.post_author_id) return fail({ status: 409, error: 'The account that posted this no longer exists' })
      const { rowCount } = await db.query('SELECT 1 FROM user_warnings WHERE report_id = $1', [report.id])
      if (rowCount) return fail({ status: 409, error: 'A warning was already sent for this report' })
      const message = note ? `${STANDALONE_WARNING}\n\nModerator note: ${note}` : STANDALONE_WARNING
      await db.query(
        `INSERT INTO user_warnings (user_id, report_id, issued_by, content_type, content_id, message) VALUES ($1, $2, $3, $4, $5, $6)`,
        [report.post_author_id, report.id, req.userId, report.content_type, contentId, message])
      await notify(db, report.post_author_id, 'content_warning', 'report', report.id, STANDALONE_WARNING)
    }
    if (STATUS_TEXT[action]) await notify(db, report.reported_by, 'report_update', 'report', report.id, STATUS_TEXT[action])
    const newlyVerified = (action === 'verify' || (action === 'remove' && !report.verified_at)) && report.post_author_id
    if (newlyVerified) {
      suspension = await checkSuspension(db, report.post_author_id, {
        onSuspend: (client, user) => (user.role === 'moderator' ? releaseAssignedPapers(client, user.id, req.userId, 'Moderator was suspended') : null),
      })
    }
    await audit(db, req.userId, REPORT_AUDIT_ACTION[action], 'report', report.id, { contentType: report.content_type, contentId, ownerId: report.post_author_id, ...(note && { note }), ...(suspension.suspended && { autoSuspended: true }) })
    const { rows: [updated] } = await db.query('SELECT id, status FROM reports WHERE id = $1', [report.id])
    return { report: updated, owner: { name: report.owner_name, email: report.owner_email }, excerpt: report.post_excerpt, removed, suspension, warned: action === 'warn' }
  })
  if (result.problem) return sendProblem(res, result.problem)
  if (reelFile) await removeReelFile(reelFile)
  if (result.owner.email && (result.removed || result.warned)) {
    watchInBackground(mailer.send({
      to: result.owner.email,
      ...postRemovedEmail({
        name: result.owner.name, removed: result.removed,
        excerpt: String(result.excerpt ?? '').replace(/\s+/g, ' ').trim().slice(0, 160),
        message: result.removed ? WARNING_MESSAGE : STANDALONE_WARNING, note, link: `${appBase(req)}/notifications`,
      }),
    }), 'content_warning_mail_failed')
  }
  if (result.suspension.suspended && result.owner.email) {
    watchInBackground(mailer.send({ to: result.owner.email, ...accountSuspendedEmail({ name: result.owner.name, message: SUSPENSION_MESSAGE, link: `${appBase(req)}/login` }) }), 'suspension_mail_failed')
  }
  res.json({ id: String(result.report.id), status: result.report.status, contentRemoved: result.removed, accountSuspended: result.suspension.suspended, verifiedReports: result.suspension.count ?? null })
})

app.get('/api/moderation/users/:id/report-history', auth, reportModerator, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  const { rows: [user] } = await pool.query(
    `SELECT id, name, email, role, created_at, blocked_at, blocked_kind, blocked_reason, ${CASE_VERIFIED('users.id')} AS verified_reports
     FROM users WHERE id = $1`, [req.params.id])
  if (!user) return res.status(404).json({ error: 'User not found' })
  const [reports, warnings, suspensions] = await Promise.all([
    pool.query(`SELECT r.id, r.content_type, r.category, r.status, r.created_at, r.verified_at, r.content_removed_at, reporter.name AS reporter_name,
        left(r.post_excerpt, 160) AS content_text
      FROM reports r JOIN users reporter ON reporter.id = r.reported_by WHERE r.post_author_id = $1 ORDER BY r.created_at DESC LIMIT 50`, [user.id]),
    pool.query(`SELECT w.id, w.message, w.content_type, w.content_removed, w.created_at, issuer.name AS issued_by_name
      FROM user_warnings w LEFT JOIN users issuer ON issuer.id = w.issued_by WHERE w.user_id = $1 ORDER BY w.created_at DESC LIMIT 50`, [user.id]),
    pool.query(`SELECT s.id, s.kind, s.reason, s.verified_reports, s.suspended_at, s.restored_at, s.restore_reason,
        sb.name AS suspended_by_name, rb.name AS restored_by_name
      FROM account_suspensions s LEFT JOIN users sb ON sb.id = s.suspended_by LEFT JOIN users rb ON rb.id = s.restored_by
      WHERE s.user_id = $1 ORDER BY s.suspended_at DESC`, [user.id]),
  ])
  res.json({ user, threshold: SUSPENSION_THRESHOLD, reports: reports.rows, warnings: warnings.rows, suspensions: suspensions.rows })
})

async function authorBurstSignals(targetType, authorId, text, excludeId = null) {
  if (!authorId) return { recentPostCount: 0, duplicateRecent: false }
  const tableMap = {
    post: { table: 'posts', col: 'body' },
    comment: { table: 'comments', col: 'body' },
    paper_comment: { table: 'paper_comments', col: 'body' },
    reel_comment: { table: 'reel_comments', col: 'body' },
    paper: { table: 'papers', col: 'abstract' },
  }
  const spec = tableMap[targetType]
  if (!spec) return { recentPostCount: 0, duplicateRecent: false }
  const normalized = String(text ?? '').trim().toLowerCase()
  const { rows: [counts] } = await pool.query(
    `SELECT count(*)::int AS recent_count,
            bool_or(lower(trim(${spec.col})) = $3 AND length($3) >= 12) AS dup
     FROM ${spec.table}
     WHERE user_id = $1 AND created_at > now() - interval '15 minutes'
       AND ($2::bigint IS NULL OR id <> $2::bigint)`,
    [authorId, excludeId, normalized],
  )
  return {
    recentPostCount: counts?.recent_count ?? 0,
    duplicateRecent: Boolean(counts?.dup),
  }
}

async function scanContentForModeration({ targetType, targetId, authorId, title = '', text = '', doi = '', similarityScore = 0, imageBuffer = null, imageMime = null }) {
  const burst = await authorBurstSignals(targetType, authorId, text, targetId)
  const analysis = await analyzeContentWithAI({
    targetType,
    title,
    text,
    doi,
    recentPostCount: burst.recentPostCount,
    duplicateRecent: burst.duplicateRecent,
    similarityScore,
    imageBuffer,
    imageMime,
    chatFn: aiChat,
    visionFn: generateWithGemini,
  })
  return persistModerationFlag(pool, {
    targetType,
    targetId,
    authorId,
    analysis,
    source: analysis.source || 'auto',
    recordClear: true,
  })
}

app.get('/api/moderation/flags/summary', auth, reportModerator, async (_req, res) => {
  const [{ rows: [counts] }, { rows: repeatAuthors }] = await Promise.all([
    pool.query(`SELECT
        count(*)::int AS total_scanned,
        count(*) FILTER (WHERE status <> 'clear')::int AS total_flagged,
        count(*) FILTER (WHERE status <> 'clear' AND severity IN ('high', 'critical'))::int AS high_risk,
        count(*) FILTER (WHERE resolution = 'approved')::int AS approved,
        count(*) FILTER (WHERE resolution IN ('rejected', 'removed'))::int AS rejected,
        count(*) FILTER (WHERE status = 'pending')::int AS pending,
        count(*) FILTER (WHERE status = 'escalated')::int AS escalated,
        count(*) FILTER (WHERE status IN ('pending', 'escalated') AND severity IN ('high', 'critical'))::int AS urgent,
        count(*) FILTER (WHERE status = 'pending' AND category = 'spam')::int AS spam,
        count(*) FILTER (WHERE status = 'pending' AND category = 'abusive')::int AS abusive,
        count(*) FILTER (WHERE status = 'pending' AND category = 'suspicious_submission')::int AS suspicious_submission,
        count(*) FILTER (WHERE status = 'pending' AND category = 'inappropriate_comment')::int AS inappropriate_comment,
        count(*) FILTER (WHERE status = 'reviewed')::int AS reviewed,
        count(*) FILTER (WHERE status = 'actioned')::int AS actioned,
        count(*) FILTER (WHERE status = 'dismissed')::int AS dismissed,
        count(*) FILTER (WHERE status <> 'clear')::int AS total
      FROM moderation_flags`),
    pool.query(`SELECT u.id, u.name, u.email, u.role, count(f.id)::int AS flag_count, max(f.score)::int AS max_score
      FROM moderation_flags f JOIN users u ON u.id = f.author_id
      WHERE f.status IN ('pending', 'actioned', 'escalated')
      GROUP BY u.id, u.name, u.email, u.role
      HAVING count(f.id) >= 2
      ORDER BY flag_count DESC, max_score DESC LIMIT 10`),
  ])
  res.json({ ...counts, repeat_authors: repeatAuthors })
})

app.get('/api/moderation/flags', auth, reportModerator, async (req, res) => {
  const status = String(req.query.status ?? 'pending')
  if (![...FLAG_STATUSES, 'all'].includes(status)) return res.status(400).json({ error: 'Unknown flag status' })
  const category = String(req.query.category ?? 'all')
  if (category !== 'all' && !Object.hasOwn(FLAG_CATEGORIES, category)) return res.status(400).json({ error: 'Unknown flag category' })
  const severity = String(req.query.severity ?? 'all')
  if (severity !== 'all' && !FLAG_SEVERITIES.includes(severity)) return res.status(400).json({ error: 'Unknown severity' })
  const targetType = String(req.query.targetType ?? 'all')
  if (targetType !== 'all' && !FLAG_TARGET_TYPES.includes(targetType)) return res.status(400).json({ error: 'Unknown content type' })
  const { page, limit, offset } = pageParams(req.query)
  const where = `WHERE (($1 = 'all' AND f.status <> 'clear') OR f.status = $1)
    AND ($2 = 'all' OR f.category = $2)
    AND ($3 = 'all' OR f.severity = $3)
    AND ($4 = 'all' OR f.target_type = $4)`
  const params = [status, category, severity, targetType]
  const [{ rows }, count] = await Promise.all([
    pool.query(
      `SELECT f.id, f.target_type, f.target_id, f.author_id, f.category, f.severity, f.score,
              f.spam_score, f.abuse_score, f.confidence_score, f.model_version, f.reasons,
              f.content_excerpt, f.ai_summary, f.recommendation, f.source, f.status, f.resolution, f.decision_note,
              f.reviewed_at, f.escalated_at, f.created_at, f.updated_at,
              author.name AS author_name, author.email AS author_email, author.role AS author_role,
              author.blocked_at AS author_blocked_at,
              reviewer.name AS reviewed_by_name,
              escalator.name AS escalated_by_name,
              (SELECT count(*)::int FROM moderation_flags o WHERE o.author_id = f.author_id AND o.id <> f.id AND o.status <> 'clear') AS author_prior_flags
       FROM moderation_flags f
       LEFT JOIN users author ON author.id = f.author_id
       LEFT JOIN users reviewer ON reviewer.id = f.reviewed_by
       LEFT JOIN users escalator ON escalator.id = f.escalated_by
       ${where}
       ORDER BY CASE f.status WHEN 'escalated' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, f.score DESC, f.created_at DESC
       LIMIT $5 OFFSET $6`,
      [...params, limit, offset],
    ),
    pool.query(`SELECT count(*)::int AS total FROM moderation_flags f ${where}`, params),
  ])
  res.json({ flags: rows, page, limit, total: count.rows[0].total })
})

app.post('/api/moderation/flags/scan', auth, reportModerator, writeLimiter, async (req, res) => {
  const [posts, comments, paperComments, reelComments, papers] = await Promise.all([
    pool.query('SELECT id, user_id, body FROM posts WHERE length(trim(body)) > 0 ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT id, user_id, body FROM comments WHERE length(trim(body)) > 0 ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT id, user_id, body FROM paper_comments WHERE length(trim(body)) > 0 ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT id, user_id, body FROM reel_comments WHERE length(trim(body)) > 0 ORDER BY created_at DESC LIMIT 100'),
    pool.query(`SELECT p.id, p.user_id, p.title, p.abstract, p.doi,
                  coalesce((SELECT max(s.score) FROM paper_similarities s WHERE s.paper_id = p.id), 0) AS max_sim
                FROM papers p ORDER BY p.created_at DESC LIMIT 100`),
  ])
  let scanned = 0
  let flagged = 0
  const check = async (targetType, row, extra = {}) => {
    scanned += 1
    const analysis = analyzeContent({ targetType, ...extra })
    await persistModerationFlag(pool, { targetType, targetId: row.id, authorId: row.user_id, analysis, source: 'auto', recordClear: true })
    if (analysis.flagged) flagged += 1
  }
  for (const r of posts.rows) await check('post', r, { text: r.body })
  for (const r of comments.rows) await check('comment', r, { text: r.body })
  for (const r of paperComments.rows) await check('paper_comment', r, { text: r.body })
  for (const r of reelComments.rows) await check('reel_comment', r, { text: r.body })
  for (const r of papers.rows) await check('paper', r, { title: r.title, text: r.abstract, doi: r.doi, similarityScore: Number(r.max_sim ?? 0) })
  await audit(pool, req.userId, 'moderation_flag.scan', 'moderation', 'batch', { scanned, flagged })
  res.json({ scanned, flagged })
})

app.post('/api/moderation/flags/:id/assist', auth, reportModerator, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Flag not found' })
  const { rows: [flag] } = await pool.query(
    `SELECT f.*, (SELECT count(*)::int FROM moderation_flags o WHERE o.author_id = f.author_id AND o.id <> f.id AND o.status <> 'clear') AS prior_flags
     FROM moderation_flags f WHERE f.id = $1`,
    [req.params.id],
  )
  if (!flag) return res.status(404).json({ error: 'Flag not found' })
  const brief = await generateModeratorBrief(flag, { chatFn: aiChat, priorFlags: flag.prior_flags ?? 0 })
  await pool.query(
    `UPDATE moderation_flags SET ai_summary = $2, recommendation = $3, updated_at = now() WHERE id = $1`,
    [flag.id, brief.summary, brief.recommendation?.recommendedAction ?? null],
  )
  res.json(brief)
})

const FLAG_AUDIT_ACTION = {
  approve: 'moderation_flag.approved',
  reject: 'moderation_flag.rejected',
  escalate: 'moderation_flag.escalated',
  dismiss: 'moderation_flag.dismissed',
  warn: 'moderation_flag.warned',
  remove: 'moderation_flag.removed',
}

app.post('/api/moderation/flags/:id/:action', auth, reportModerator, writeLimiter, async (req, res) => {
  if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Flag not found' })
  const action = req.params.action
  const rule = flagAction(action)
  if (!rule) return res.status(404).json({ error: 'Unknown moderation action' })
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
  if (note.length > 1000) return res.status(400).json({ error: 'Keep the note under 1,000 characters', field: 'note' })

  let reelFile = null
  const result = await inTransaction(async (db) => {
    const { rows: [flag] } = await db.query(
      `SELECT f.*, u.role AS owner_role, u.name AS owner_name, u.email AS owner_email
       FROM moderation_flags f LEFT JOIN users u ON u.id = f.author_id WHERE f.id = $1 FOR UPDATE OF f`,
      [req.params.id],
    )
    const problem = flagActionProblem({ flag, action, actorId: req.userId, actorRole: req.userRole, ownerRole: flag?.owner_role })
    if (problem) return fail(problem)

    let removed = false
    if (action === 'remove' || (action === 'reject' && flag.target_type !== 'paper')) {
      if (flag.target_type === 'post') {
        const { rows: [post] } = await db.query('DELETE FROM posts WHERE id = $1 RETURNING image_id', [flag.target_id])
        if (post?.image_id) await db.query('DELETE FROM images WHERE id = $1', [post.image_id])
        removed = Boolean(post)
      } else if (flag.target_type === 'comment') {
        const { rowCount } = await db.query('DELETE FROM comments WHERE id = $1', [flag.target_id])
        removed = rowCount > 0
      } else if (flag.target_type === 'paper_comment') {
        const { rowCount } = await db.query('DELETE FROM paper_comments WHERE id = $1', [flag.target_id])
        removed = rowCount > 0
      } else if (flag.target_type === 'reel_comment') {
        const { rowCount } = await db.query('DELETE FROM reel_comments WHERE id = $1', [flag.target_id])
        removed = rowCount > 0
      } else if (flag.target_type === 'reel') {
        const { rows: [reel] } = await db.query('DELETE FROM reels WHERE id = $1 RETURNING file_id, cover_image_id', [flag.target_id])
        if (reel?.cover_image_id) await db.query('DELETE FROM images WHERE id = $1', [reel.cover_image_id])
        reelFile = reel?.file_id ?? null
        removed = Boolean(reel)
      } else if (flag.target_type === 'paper') {
        return fail({ status: 400, error: 'Review and reject suspicious papers from the Research papers queue instead of deleting them here.' })
      }
      if (flag.author_id) {
        const msg = note ? `${FLAG_WARNING_MESSAGE}\n\nModerator note: ${note}` : FLAG_WARNING_MESSAGE
        await db.query(
          `INSERT INTO user_warnings (user_id, issued_by, content_type, content_id, content_removed, message)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [flag.author_id, req.userId, ['post', 'reel'].includes(flag.target_type) ? flag.target_type : null, flag.target_id, removed, msg],
        )
        await notify(db, flag.author_id, 'content_warning', flag.target_type, flag.target_id, FLAG_WARNING_MESSAGE)
      }
    } else if (action === 'warn') {
      if (!flag.author_id) return fail({ status: 409, error: 'The author account no longer exists' })
      const msg = note ? `${FLAG_WARNING_MESSAGE}\n\nModerator note: ${note}` : FLAG_WARNING_MESSAGE
      await db.query(
        `INSERT INTO user_warnings (user_id, issued_by, content_type, content_id, content_removed, message)
         VALUES ($1, $2, $3, $4, false, $5)`,
        [flag.author_id, req.userId, ['post', 'reel'].includes(flag.target_type) ? flag.target_type : null, flag.target_id, msg],
      )
      await notify(db, flag.author_id, 'content_warning', flag.target_type, flag.target_id, FLAG_WARNING_MESSAGE)
    } else if (action === 'escalate') {
      await db.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
         SELECT id, $2, 'moderation_alert', 'moderation_flag', $1, $3
         FROM users WHERE role = 'admin' AND blocked_at IS NULL`,
        [flag.id, req.userId, `Escalated ${flag.target_type.replace('_', ' ')} flag (${flag.severity}, ${flag.score}/100)${note ? `: ${note.slice(0, 180)}` : '.'}`.slice(0, 500)],
      )
    }

    const { rows: [updated] } = action === 'escalate'
      ? await db.query(
          `UPDATE moderation_flags
           SET status = $2, resolution = $3, decision_note = nullif($4::text, ''), escalated_by = $5, escalated_at = now(), updated_at = now()
           WHERE id = $1
           RETURNING id, status, resolution`,
          [flag.id, rule.to, rule.resolution, note, req.userId],
        )
      : await db.query(
          `UPDATE moderation_flags
           SET status = $2, resolution = $3, decision_note = nullif($4::text, ''), reviewed_by = $5, reviewed_at = now(), updated_at = now()
           WHERE id = $1
           RETURNING id, status, resolution`,
          [flag.id, rule.to, rule.resolution, note, req.userId],
        )
    await audit(db, req.userId, FLAG_AUDIT_ACTION[action], 'moderation_flag', flag.id, {
      targetType: flag.target_type,
      targetId: String(flag.target_id),
      category: flag.category,
      severity: flag.severity,
      score: flag.score,
      removed,
      ...(note && { note }),
    })
    return { flag: updated, removed }
  })
  if (result.problem) return sendProblem(res, result.problem)
  if (reelFile) await removeReelFile(reelFile)
  res.json({ id: String(result.flag.id), status: result.flag.status, resolution: result.flag.resolution, contentRemoved: result.removed })
})

app.get('/api/admin/suspensions', auth, requireAdmin, async (_req, res) => {
  const [active, history] = await Promise.all([
    pool.query(`SELECT u.id, u.name, u.email, u.role, u.blocked_at AS suspended_at, u.blocked_reason AS reason, u.blocked_kind AS kind,
        ${CASE_VERIFIED('u.id')} AS verified_reports, (SELECT count(*)::int FROM user_warnings w WHERE w.user_id = u.id) AS warnings,
        by_user.name AS suspended_by_name
      FROM users u LEFT JOIN users by_user ON by_user.id = u.blocked_by
      WHERE u.blocked_at IS NOT NULL ORDER BY u.blocked_at DESC LIMIT 200`),
    pool.query(`SELECT s.id, s.user_id, u.name, u.email, s.kind, s.reason, s.suspended_at, s.restored_at, s.restore_reason, rb.name AS restored_by_name
      FROM account_suspensions s JOIN users u ON u.id = s.user_id LEFT JOIN users rb ON rb.id = s.restored_by
      WHERE s.restored_at IS NOT NULL ORDER BY s.restored_at DESC LIMIT 50`),
  ])
  res.json({ suspended: active.rows, restored: history.rows, threshold: SUSPENSION_THRESHOLD })
})

app.get('/api/admin/overview', auth, requireAdmin, async (_req, res) => {
  const [{ rows: totals }, { rows: daily }, { rows: recent }] = await Promise.all([
    pool.query(`SELECT
        (SELECT count(*)::int FROM users) AS users_total,
        (SELECT count(*)::int FROM users WHERE blocked_at IS NULL AND email_verified_at IS NOT NULL
          AND (last_login_at > now() - interval '30 days' OR EXISTS (
            SELECT 1 FROM auth_sessions s WHERE s.user_id = users.id AND s.revoked_at IS NULL AND s.expires_at > now() AND s.last_seen_at > now() - interval '30 days'))) AS users_active,
        (SELECT count(*)::int FROM users WHERE blocked_at IS NOT NULL) AS users_blocked,
        (SELECT count(*)::int FROM users WHERE email_verified_at IS NULL) AS users_unverified,
        (SELECT count(*)::int FROM users WHERE role = 'moderator') AS moderators_total,
        (SELECT count(*)::int FROM users WHERE role = 'moderator' AND blocked_at IS NOT NULL) AS moderators_suspended,
        (SELECT count(*)::int FROM papers) AS papers_total,
        (SELECT count(*)::int FROM papers WHERE status = 'coauthor_check') AS papers_coauthor_check,
        (SELECT count(*)::int FROM papers WHERE status = 'pending') AS papers_pending,
        (SELECT count(*)::int FROM papers WHERE status = 'under_review') AS papers_under_review,
        (SELECT count(*)::int FROM papers WHERE status = 'revision_requested') AS papers_revision_requested,
        (SELECT count(*)::int FROM papers WHERE status = 'approved') AS papers_approved,
        (SELECT count(*)::int FROM papers WHERE status = 'rejected') AS papers_rejected,
        (SELECT count(*)::int FROM papers WHERE status = 'published') AS papers_published,
        (SELECT count(*)::int FROM reports WHERE status = 'pending') AS reports_pending`),
    pool.query(`SELECT d::date AS day,
        (SELECT count(*)::int FROM papers WHERE created_at >= d AND created_at < d + interval '1 day') AS submitted,
        (SELECT count(*)::int FROM users WHERE created_at >= d AND created_at < d + interval '1 day') AS signups
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') AS d
      ORDER BY d`),
    pool.query(`SELECT a.id, a.action, a.target_type, a.target_id, a.created_at, a.actor_id, u.name AS actor_name,
        COALESCE(a.actor_role, u.role) AS actor_role, CASE a.target_type WHEN 'user' THEN (SELECT tu.name FROM users tu WHERE tu.id::text = a.target_id) WHEN 'paper' THEN (SELECT tp.title FROM papers tp WHERE tp.id::text = a.target_id) END AS target_name
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.id DESC LIMIT 8`),
  ])
  res.json({ ...totals[0], daily, recent })
})

const ADMIN_USER_STATUSES = ['active', 'blocked', 'unverified']
app.get('/api/admin/users', auth, requireAdmin, async (req, res) => {
  const role = String(req.query.role ?? '')
  const status = String(req.query.status ?? '')
  if (role && !['admin', 'moderator', 'author', 'user'].includes(role)) return res.status(400).json({ error: 'Unknown role', field: 'role' })
  if (status && !ADMIN_USER_STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status', field: 'status' })
  const { page, limit, offset } = pageParams(req.query)
  const values = []
  const conditions = []
  const q = cleanText(req.query.q, 100)
  if (q) {
    values.push(likePattern(q))
    conditions.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`)
  }
  if (role) {
    values.push(role)
    conditions.push(`u.role = $${values.length}`)
  }
  if (status === 'blocked') conditions.push('u.blocked_at IS NOT NULL')
  if (status === 'active') conditions.push('u.blocked_at IS NULL AND u.email_verified_at IS NOT NULL')
  if (status === 'unverified') conditions.push('u.email_verified_at IS NULL')
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const [{ rows }, count] = await Promise.all([
    pool.query(`SELECT u.id, u.name, u.email, u.role, u.created_at, u.last_login_at, u.blocked_at, u.blocked_reason,
        u.email_verified_at IS NOT NULL AS email_verified, u.profile_image_id,
        (SELECT count(*)::int FROM papers p WHERE p.user_id = u.id) AS paper_count,
        (SELECT count(*)::int FROM posts WHERE user_id = u.id) AS post_count
      FROM users u ${where}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, u.created_at DESC, u.id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, offset]),
    pool.query(`SELECT count(*)::int AS total FROM users u ${where}`, values),
  ])
  res.json({
    users: rows.map(({ profile_image_id, ...user }) => ({ ...user, avatar_url: avatarUrl(profile_image_id) })),
    page, limit, total: count.rows[0].total,
  })
})

app.get('/api/admin/users/:id', auth, requireAdmin, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  const { rows } = await pool.query(`
    SELECT u.id, u.name, u.email, u.role, u.created_at, u.last_login_at, u.blocked_at, u.blocked_reason,
      u.email_verified_at, u.profile_image_id, blocker.name AS blocked_by_name,
      COALESCE(up.institution, '') AS institution, COALESCE(up.department, '') AS department,
      COALESCE(up.research_interests, '{}') AS research_interests, COALESCE(up.bio, '') AS bio,
      (SELECT count(*)::int FROM posts WHERE user_id = u.id) AS post_count,
      (SELECT count(*)::int FROM follows WHERE followee_id = u.id) AS follower_count,
      (SELECT count(*)::int FROM auth_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now()) AS active_sessions,
      (SELECT max(s.last_seen_at) FROM auth_sessions s WHERE s.user_id = u.id) AS last_seen_at
    FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id LEFT JOIN users blocker ON blocker.id = u.blocked_by
    WHERE u.id = $1`, [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'User not found' })
  const [{ rows: papers }, { rows: activity }, moderation] = await Promise.all([
    pool.query(`SELECT p.id, p.title, p.domain, p.status, p.round, p.created_at, p.reviewed_at, p.published_at,
        p.user_id <> $1 AS coauthored, reviewer.name AS reviewer_name
      FROM papers p LEFT JOIN users reviewer ON reviewer.id = p.reviewed_by
      WHERE p.user_id = $1 OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))
      ORDER BY p.created_at DESC LIMIT 50`, [req.params.id]),
    pool.query(`SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at,
        COALESCE(a.actor_role, u.role) AS actor_role, u.name AS actor_name, a.actor_id, CASE a.target_type WHEN 'user' THEN (SELECT tu.name FROM users tu WHERE tu.id::text = a.target_id) WHEN 'paper' THEN (SELECT tp.title FROM papers tp WHERE tp.id::text = a.target_id) END AS target_name
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.actor_id = $1 OR (a.target_type = 'user' AND a.target_id = $1::text)
      ORDER BY a.created_at DESC, a.id DESC LIMIT 30`, [req.params.id]),
    rows[0].role === 'moderator' ? moderatorActivity(req.params.id) : null,
  ])
  const { profile_image_id, ...user } = rows[0]
  res.json({ ...user, avatar_url: avatarUrl(profile_image_id), papers, activity, moderation })
})

async function releaseAssignedPapers(db, moderatorId, actorId, reason) {
  const { rows } = await db.query(
    `UPDATE papers SET status = 'pending', assigned_to = NULL, review_started_at = NULL, updated_at = now()
     WHERE assigned_to = $1 AND status = 'under_review' RETURNING id, round`, [moderatorId]
  )
  for (const paper of rows) {
    await db.query(
      "INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, 'released', $3, $4)",
      [paper.id, actorId, reason, paper.round]
    )
  }
  return rows.length
}

async function setBlocked(req, res, blocking) {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  const reason = cleanText(req.body?.reason, 500)
  if (blocking && (reason.length < 5 || reason.length > 500)) return res.status(400).json({ error: 'Give a reason of 5 to 500 characters', field: 'reason' })
  if (!blocking && reason.length > 500) return res.status(400).json({ error: 'Keep the reason under 500 characters', field: 'reason' })
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, name, role, blocked_at FROM users WHERE id = $1 FOR UPDATE', [req.params.id])
    const target = rows[0]
    const problem = blockProblem({ actorId: req.userId, actorRole: req.userRole, target, blocking })
    if (problem) return fail(problem)
    let released = 0
    if (blocking) {
      await db.query("UPDATE users SET blocked_at = now(), blocked_reason = $2, blocked_by = $3, blocked_kind = 'manual' WHERE id = $1", [target.id, reason, req.userId])
      await db.query("INSERT INTO account_suspensions (user_id, kind, reason, suspended_by) VALUES ($1, 'manual', $2, $3) ON CONFLICT DO NOTHING", [target.id, reason, req.userId])
      await db.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [target.id])
      if (target.role === 'moderator') released = await releaseAssignedPapers(db, target.id, req.userId, 'Moderator was suspended')
    } else {
      await db.query('UPDATE users SET blocked_at = NULL, blocked_reason = NULL, blocked_by = NULL, blocked_kind = NULL WHERE id = $1', [target.id])
      await db.query('UPDATE account_suspensions SET restored_at = now(), restored_by = $2, restore_reason = nullif($3::text, \'\') WHERE user_id = $1 AND restored_at IS NULL', [target.id, req.userId, reason])
      await notify(db, target.id, 'account_restored', 'user', target.id, 'Your account has been restored by the platform administrator. You can sign in again.')
    }
    const action = target.role === 'moderator'
      ? (blocking ? 'moderator.suspended' : 'moderator.reactivated')
      : (blocking ? 'user.blocked' : 'user.unblocked')
    await audit(db, req.userId, action, 'user', target.id, { role: target.role, ...(blocking ? { reason, releasedPapers: released } : reason && { reason }) })
    return { id: target.id }
  })
  if (result.problem) return sendProblem(res, result.problem)
  const { rows } = await pool.query('SELECT id, name, role, blocked_at, blocked_reason FROM users WHERE id = $1', [result.id])
  res.json(rows[0])
}

app.patch('/api/admin/users/:id/block', auth, requireAdmin, writeLimiter, (req, res) => setBlocked(req, res, true))
app.patch('/api/admin/users/:id/unblock', auth, requireAdmin, writeLimiter, (req, res) => setBlocked(req, res, false))

async function changeRole(req, res, findTarget, nextRole) {
  const result = await inTransaction(async (db) => {
    const target = await findTarget(db)
    const problem = roleChangeProblem({ actorId: req.userId, actorRole: req.userRole, target, nextRole })
    if (problem) return fail(problem)
    await db.query('UPDATE users SET role = $2 WHERE id = $1', [target.id, nextRole])
    let released = 0
    if (target.role === 'moderator') released = await releaseAssignedPapers(db, target.id, req.userId, 'Moderator role was removed')
    const action = nextRole === 'moderator' ? 'moderator.added' : target.role === 'moderator' ? 'moderator.removed' : 'user.role_changed'
    await audit(db, req.userId, action, 'user', target.id, { from: target.role, to: nextRole, releasedPapers: released })
    return { id: target.id }
  })
  if (result.problem) return sendProblem(res, result.problem)
  const { rows } = await pool.query('SELECT id, name, email, role, blocked_at FROM users WHERE id = $1', [result.id])
  res.json(rows[0])
}

const lockUser = (column, value) => async (db) => (await db.query(
  `SELECT id, name, email, role, blocked_at, email_verified_at FROM users WHERE ${column} = $1 FOR UPDATE`, [value]
)).rows[0]

app.put('/api/admin/users/:id/role', auth, requireAdmin, writeLimiter, (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  return changeRole(req, res, lockUser('id', req.params.id), String(req.body?.role ?? ''))
})

app.put('/api/admin/users/:id/password', auth, requireAdmin, writeLimiter, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'User not found' })
  if (String(req.params.id) === String(req.userId)) return res.status(403).json({ error: 'Change your own password in Settings', code: 'self' })
  const password = String(req.body?.password ?? '')
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, name, email, role FROM users WHERE id = $1 FOR UPDATE', [req.params.id])
    const target = rows[0]
    if (!target) return fail({ status: 404, error: 'User not found' })
    if (target.role === 'admin') return fail({ status: 403, error: 'Super Admin passwords can only be changed by their owner' })
    const weakness = passwordProblem(password, target)
    if (weakness) return fail({ status: 400, error: weakness, field: 'password' })
    await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [target.id, await bcrypt.hash(password, 10)])
    await db.query('DELETE FROM password_resets WHERE user_id = $1 AND used_at IS NULL', [target.id])
    const signedOut = await db.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [target.id])
    await audit(db, req.userId, 'user.password_set', 'user', target.id, { role: target.role, sessionsRevoked: signedOut.rowCount })
    return { id: target.id, name: target.name, sessionsRevoked: signedOut.rowCount }
  })
  if (result.problem) return sendProblem(res, result.problem)
  res.json({ message: `Password updated for ${result.name}`, sessions_revoked: result.sessionsRevoked })
})

app.post('/api/admin/moderators', auth, requireAdmin, writeLimiter, (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (emailProblem(email)) return res.status(400).json({ error: 'Enter a valid email address', field: 'email' })
  return changeRole(req, res, lockUser('email', email), 'moderator')
})

app.get('/api/admin/moderators', auth, requireAdmin, async (req, res) => {
  const status = String(req.query.status ?? '')
  if (status && !['active', 'suspended'].includes(status)) return res.status(400).json({ error: 'Status must be active or suspended', field: 'status' })
  const values = []
  const conditions = ["u.role = 'moderator'"]
  const q = cleanText(req.query.q, 100)
  if (q) {
    values.push(likePattern(q))
    conditions.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`)
  }
  if (status === 'active') conditions.push('u.blocked_at IS NULL')
  if (status === 'suspended') conditions.push('u.blocked_at IS NOT NULL')
  const { rows } = await pool.query(`
    SELECT u.id, u.name, u.email, u.created_at, u.last_login_at, u.blocked_at, u.blocked_reason, u.profile_image_id,
      count(pr.id) FILTER (WHERE pr.decision = 'approved')::int AS approved,
      count(pr.id) FILTER (WHERE pr.decision = 'rejected')::int AS rejected,
      count(pr.id) FILTER (WHERE pr.decision = 'revision_requested')::int AS revision_requested,
      max(pr.created_at) AS last_action_at,
      (SELECT count(*)::int FROM papers p WHERE p.assigned_to = u.id AND p.status = 'under_review') AS in_progress,
      (SELECT a.created_at FROM audit_logs a WHERE a.action = 'moderator.added' AND a.target_type = 'user' AND a.target_id = u.id::text
        ORDER BY a.created_at DESC LIMIT 1) AS moderator_since
    FROM users u LEFT JOIN paper_reviews pr ON pr.reviewer_id = u.id
      AND pr.decision IN ('approved', 'rejected', 'revision_requested')
    WHERE ${conditions.join(' AND ')}
    GROUP BY u.id ORDER BY u.blocked_at IS NOT NULL, u.name LIMIT 200`, values)
  res.json(rows.map(({ profile_image_id, ...moderator }) => ({ ...moderator, avatar_url: avatarUrl(profile_image_id) })))
})

app.get('/api/admin/moderators/:id/activity', auth, requireAdmin, async (req, res) => {
  if (!isPgId(req.params.id)) return res.status(404).json({ error: 'Moderator not found' })
  const { rows } = await pool.query('SELECT id, name, role FROM users WHERE id = $1', [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'Moderator not found' })
  res.json({ ...rows[0], ...(await moderatorActivity(rows[0].id)) })
})

app.get('/api/admin/papers', auth, requireAdmin, async (req, res) => {
  const result = await listPapers(req, { admin: true })
  if (result.problem) return sendProblem(res, result.problem)
  res.json(result)
})

app.patch('/api/admin/papers/:id/status', auth, requireAdmin, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const status = String(req.body?.status ?? '')
  const reason = cleanText(req.body?.reason, 2000)
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query('SELECT id, user_id, title, status, round, authors FROM papers WHERE id = $1 FOR UPDATE', [req.params.id])
    const paper = rows[0]
    const problem = overrideProblem({ paper, actorRole: req.userRole, status, reason })
    if (problem) return fail(problem)
    const updates = {
      pending: 'assigned_to = NULL, review_started_at = NULL, published_at = NULL, published_by = NULL',
      under_review: 'assigned_to = $2, review_started_at = now(), published_at = NULL, published_by = NULL',
      revision_requested: 'reviewed_by = $2, reviewed_at = now(), revision_note = $3, published_at = NULL, published_by = NULL',
      approved: 'reviewed_by = $2, reviewed_at = now(), rejection_reason = NULL, published_at = NULL, published_by = NULL',
      rejected: 'reviewed_by = $2, reviewed_at = now(), rejection_reason = $3, published_at = NULL, published_by = NULL',
      published: 'published_at = now(), published_by = $2, rejection_reason = NULL',
    }
    await db.query(
      `UPDATE papers SET status = $4, ${updates[status]}, updated_at = now() WHERE id = $1 AND $2::int IS NOT NULL AND $3::text IS NOT NULL`,
      [paper.id, req.userId, reason, status]
    )
    await db.query(
      "INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, 'status_changed', $3, $4)",
      [paper.id, req.userId, `Status changed from ${paper.status.replace('_', ' ')} to ${status.replace('_', ' ')}. ${reason}`, paper.round]
    )
    await audit(db, req.userId, status === 'published' ? 'paper.published' : 'paper.status_changed', 'paper', paper.id, { from: paper.status, to: status, reason: reason.slice(0, 500), override: true })
    const label = { pending: 'moved back to the review queue', under_review: 'is under review', revision_requested: 'needs changes', approved: 'was approved', rejected: 'was rejected', published: 'was published' }[status]
    await notifyPaperAuthors(db, paper, `An administrator updated "${paper.title.slice(0, 200)}": it ${label}. ${reason.slice(0, 200)}`)
    return { id: paper.id }
  })
  if (result.problem) return sendProblem(res, result.problem)
  res.json(await loadModerationPaper(result.id, req))
})

app.get('/api/admin/audit-logs', auth, deskOnly('audit.read'), async (req, res) => {
  const { page, limit, offset } = pageParams(req.query, { max: 100, fallback: 50 })
  const values = []
  const conditions = []
  const action = cleanText(req.query.action, 80)
  if (action) {
    values.push(`${action.replace(/[\\%_]/g, '\\$&')}%`)
    conditions.push(`a.action LIKE $${values.length}`)
  }
  const q = cleanText(req.query.q, 100)
  if (q) {
    values.push(likePattern(q))
    conditions.push(`(u.name ILIKE $${values.length} OR a.action ILIKE $${values.length} OR a.target_id ILIKE $${values.length})`)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const [{ rows }, countResult] = await Promise.all([
    pool.query(`SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at, a.actor_id,
        u.name AS actor_name, COALESCE(a.actor_role, u.role) AS actor_role, CASE a.target_type WHEN 'user' THEN (SELECT tu.name FROM users tu WHERE tu.id::text = a.target_id) WHEN 'paper' THEN (SELECT tp.title FROM papers tp WHERE tp.id::text = a.target_id) END AS target_name
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${where}
      ORDER BY a.created_at DESC, a.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, offset]),
    pool.query(`SELECT count(*)::int AS total FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${where}`, values),
  ])
  res.json({ items: rows, page, limit, total: countResult.rows[0].total })
})

app.get('/api/papers/:id/pdf', optionalAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(
    'SELECT id, user_id, status, authors, pdf_data, pdf_filename FROM papers WHERE id = $1',
    [req.params.id]
  )
  const paper = rows[0]
  if (!paper || !canReadPaperPdf(paper, req)) return res.status(404).json({ error: 'Paper not found' })
  sendPdf(res, paper)
})

const OPEN_FOR_REVIEW = ['pending', 'under_review']
const isOpenForReview = (status) => OPEN_FOR_REVIEW.includes(status)

function canReadPaperPdf(paper, req) {
  if (paper.status === 'published') return true
  if (!req.userId) return false
  return String(paper.user_id) === String(req.userId) || isModerator(req) ||
    (paper.authors ?? []).some((a) => a.user_id != null && String(a.user_id) === String(req.userId)) ||
    (OPEN_FOR_REVIEW.includes(paper.status) && isReviewer(req))
}

function sendPdf(res, paper) {
  const filename = paper.pdf_filename.replace(/[\r\n"\\]/g, '_')
  const asciiFilename = filename.replace(/[^\x20-\x7E]/g, '_')
  const encodedFilename = encodeURIComponent(filename).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(paper.pdf_data.length),
    'Content-Disposition': `inline; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.send(paper.pdf_data)
}

function requireReviewer(req, res, next) {
  if (!isReviewer(req)) return res.status(403).json({ error: 'Peer review is open to authors, moderators and admins' })
  next()
}

const REVIEW_SELECT = `
  SELECT r.id::text AS id, r.paper_id, r.round, r.reviewer_id, u.name AS reviewer_name, r.overall_rating,
    r.originality, r.methodology, r.clarity, r.significance, r.recommendation, r.comments,
    r.confidential_comments, r.created_at, r.updated_at,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id::text, 'section', s.section, 'body', s.body,
      'status', s.status, 'author_response', s.author_response) ORDER BY s.position)
      FROM review_suggestions s WHERE s.review_id = r.id), '[]'::jsonb) AS suggestions
  FROM peer_reviews r LEFT JOIN users u ON u.id = r.reviewer_id`

const roundSummary = (reviews) => ({
  count: reviews.length,
  overall: average(reviews.map((r) => r.overall_rating)),
  ...Object.fromEntries(CRITERIA.map((c) => [c, average(reviews.map((r) => r[c]))])),
  recommendations: Object.fromEntries(RECOMMENDATIONS.map((rec) => [rec, reviews.filter((r) => r.recommendation === rec).length])),
})

async function paperVersions(paperId, current) {
  const { rows } = await pool.query(
    'SELECT round, draft, title, pdf_filename, pdf_size, submitted_at FROM paper_versions WHERE paper_id = $1 ORDER BY round, draft',
    [paperId]
  )
  return [...rows, {
    round: current.round, draft: current.draft ?? 1, title: current.title, pdf_filename: current.pdf_filename, pdf_size: current.pdf_size,
    submitted_at: (current.draft ?? 1) > 1 ? current.updated_at : current.resubmitted_at ?? current.created_at, current: true,
  }]
}

app.get('/api/reviews/queue', auth, requireReviewer, async (req, res) => {
  if (req.query.scope === 'mine') {
    const { rows } = await pool.query(`
      SELECT r.id::text AS review_id, r.round, r.overall_rating, r.recommendation, r.updated_at,
        p.id, p.title, p.domain, p.status, p.round AS current_round
      FROM peer_reviews r JOIN papers p ON p.id = r.paper_id
      WHERE r.reviewer_id = $1 ORDER BY r.updated_at DESC LIMIT 100`, [req.userId])
    return res.json(rows)
  }
  const { rows } = await pool.query(`
    SELECT p.id, p.title, p.abstract, p.domain, p.tags, p.round, p.created_at, p.resubmitted_at,
      (SELECT count(*)::int FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round) AS review_count,
      EXISTS (SELECT 1 FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round AND r.reviewer_id = $1) AS reviewed_by_me,
      EXISTS (SELECT 1 FROM peer_reviews r WHERE r.paper_id = p.id AND r.round < p.round AND r.reviewer_id = $1) AS reviewed_earlier
    FROM papers p WHERE p.status IN ('pending', 'under_review') AND p.user_id <> $1 AND NOT p.authors @> jsonb_build_array(jsonb_build_object('user_id', $1::int))
    ORDER BY reviewed_by_me, reviewed_earlier DESC, COALESCE(p.resubmitted_at, p.created_at) LIMIT 100`, [req.userId])
  res.json(rows)
})

app.get('/api/reviews/papers/:id', auth, requireReviewer, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const moderator = isModerator(req)
  const { rows } = await pool.query(`
    SELECT p.id, p.user_id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.additional_notes,
      p.pdf_filename, p.pdf_size, p.status, p.round, p.draft, p.revision_note, p.rejection_reason, p.created_at, p.updated_at,
      p.resubmitted_at, p.reviewed_at, u.name AS submitter_name, u.email AS submitter_email
    FROM papers p JOIN users u ON u.id = p.user_id WHERE p.id = $1`, [req.params.id])
  const paper = rows[0]
  const reviewedBefore = paper && (await pool.query('SELECT 1 FROM peer_reviews WHERE paper_id = $1 AND reviewer_id = $2', [paper.id, req.userId])).rowCount > 0
  const coauthor = paper && (paper.authors ?? []).some((a) => String(a.user_id) === String(req.userId))
  const ownPaper = paper && (String(paper.user_id) === String(req.userId) || coauthor)
  if (!paper || (ownPaper && !isSuperAdmin(req)) || (!moderator && !isOpenForReview(paper.status) && !reviewedBefore)) {
    return res.status(404).json({ error: 'Paper not found' })
  }
  const { rows: reviews } = await pool.query(`${REVIEW_SELECT} WHERE r.paper_id = $1 ORDER BY r.round, r.created_at, r.id`, [paper.id])
  const { rows: history } = await pool.query(`
    SELECT pr.id, pr.decision, pr.comment, pr.round, pr.created_at, u.name AS actor_name
    FROM paper_reviews pr LEFT JOIN users u ON u.id = pr.reviewer_id
    WHERE pr.paper_id = $1 ORDER BY pr.created_at, pr.id`, [paper.id])
  const mine = reviews.find((r) => r.round === paper.round && String(r.reviewer_id) === String(req.userId)) ?? null
  const responseLetter = history.findLast((h) => h.decision === 'resubmitted' && h.round === paper.round)?.comment ?? null
  const base = {
    ...paper,
    submitter_email: moderator ? paper.submitter_email : undefined,
    versions: await paperVersions(paper.id, paper),
    response_letter: responseLetter,
    previous_round: anonymise(reviews).filter((r) => r.round === paper.round - 1),
    my_review: mine,
    can_review: isOpenForReview(paper.status) && String(paper.user_id) !== String(req.userId) && !coauthor,
  }
  if (!moderator) return res.json(base)
  res.json({
    ...base,
    coauthor_checks: await coauthorChecks(paper),
    reviews,
    summary: roundSummary(reviews.filter((r) => r.round === paper.round)),
    history,
  })
})

app.put('/api/reviews/papers/:id', auth, requireReviewer, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  let review
  try {
    review = validateReview(req.body ?? {})
  } catch (err) {
    if (err.field) return res.status(400).json({ error: err.message, field: err.field })
    throw err
  }
  const client = await pool.connect()
  let open = false
  try {
    await client.query('BEGIN')
    open = true
    const stop = async (status, body) => { await client.query('ROLLBACK'); open = false; return res.status(status).json(body) }
    const { rows } = await client.query('SELECT id, user_id, title, status, round, authors FROM papers WHERE id = $1 FOR UPDATE', [req.params.id])
    const paper = rows[0]
    if (!paper || String(paper.user_id) === String(req.userId)) return await stop(404, { error: 'Paper not found' })
    if ((paper.authors ?? []).some((a) => String(a.user_id) === String(req.userId))) return await stop(403, { error: 'Co-authors cannot review their own paper' })
    if (!isOpenForReview(paper.status)) return await stop(409, { error: 'This paper is no longer under review' })
    const { rows: saved } = await client.query(`
      INSERT INTO peer_reviews (paper_id, round, reviewer_id, overall_rating, originality, methodology, clarity,
        significance, recommendation, comments, confidential_comments)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (paper_id, round, reviewer_id) DO UPDATE SET
        overall_rating = EXCLUDED.overall_rating, originality = EXCLUDED.originality,
        methodology = EXCLUDED.methodology, clarity = EXCLUDED.clarity, significance = EXCLUDED.significance,
        recommendation = EXCLUDED.recommendation, comments = EXCLUDED.comments,
        confidential_comments = EXCLUDED.confidential_comments, updated_at = now()
      RETURNING id, (xmax = 0) AS inserted`,
      [paper.id, paper.round, req.userId, review.overallRating, review.scores.originality, review.scores.methodology,
        review.scores.clarity, review.scores.significance, review.recommendation, review.comments, review.confidential]
    )
    await client.query('DELETE FROM review_suggestions WHERE review_id = $1', [saved[0].id])
    for (const [position, item] of review.suggestions.entries()) {
      await client.query(
        'INSERT INTO review_suggestions (review_id, position, section, body) VALUES ($1, $2, $3, $4)',
        [saved[0].id, position, item.section, item.body]
      )
    }
    if (saved[0].inserted) {
      await client.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
         VALUES ($1, NULL, 'paper_review', 'paper', $2, $3)`,
        [paper.user_id, paper.id, `A reviewer sent feedback on "${paper.title.slice(0, 300)}"`]
      )
    }
    const { rows: ready } = await client.query(`SELECT (p.status IN ('pending', 'under_review')
        AND EXISTS (SELECT 1 FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round)
        AND NOT EXISTS (SELECT 1 FROM peer_reviews r WHERE r.paper_id = p.id AND r.round = p.round AND r.recommendation <> 'accept')) AS ready FROM papers p WHERE p.id = $1`, [paper.id])
    if (ready[0].ready && review.recommendation === 'accept') {
      await client.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
         SELECT $1, NULL, 'paper_review', 'paper', $2::bigint, $3::text
         WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = $1 AND entity_type = 'paper' AND entity_id = $2::bigint AND text = $3::text)`,
        [paper.user_id, paper.id, `Reviewers recommend accepting "${paper.title.slice(0, 300)}". A moderator will make the final decision.`]
      )
    }
    await client.query('COMMIT')
    open = false
    const { rows: result } = await pool.query(`${REVIEW_SELECT} WHERE r.id = $1`, [saved[0].id])
    res.status(saved[0].inserted ? 201 : 200).json(result[0])
  } catch (err) {
    if (open) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.get('/api/papers/:id/feedback', auth, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(`
    SELECT p.id, p.title, p.abstract, p.doi, p.domain, p.tags, p.authors, p.additional_notes, p.pdf_filename, p.pdf_size,
      p.status, p.round, p.draft, p.revision_note, p.rejection_reason, p.created_at, p.resubmitted_at, p.reviewed_at, p.updated_at,
      p.user_id = $2 AS is_owner, u.name AS submitter_name
    FROM papers p JOIN users u ON u.id = p.user_id
    WHERE p.id = $1 AND (p.user_id = $2 OR p.authors @> jsonb_build_array(jsonb_build_object('user_id', $2::int)))`, [req.params.id, req.userId])
  const paper = rows[0]
  if (!paper) return res.status(404).json({ error: 'Paper not found' })
  const { rows: all } = await pool.query(`${REVIEW_SELECT} WHERE r.paper_id = $1 ORDER BY r.round, r.created_at, r.id`, [paper.id])
  const visible = anonymise(all).filter((r) => r.round < paper.round || !isOpenForReview(paper.status))
  const { rows: history } = await pool.query(
    'SELECT id, decision, comment, round, created_at FROM paper_reviews WHERE paper_id = $1 ORDER BY created_at, id',
    [paper.id]
  )
  res.json({
    ...paper,
    coauthor_checks: await coauthorChecks(paper),
    my_check_allowed: !paper.is_owner && paper.status === 'coauthor_check',
    reviews: visible,
    pending_review_count: isOpenForReview(paper.status) ? all.filter((r) => r.round === paper.round).length : 0,
    accept_count: isOpenForReview(paper.status) ? all.filter((r) => r.round === paper.round && r.recommendation === 'accept').length : 0,
    can_publish: paper.is_owner && nextStatus(paper.status, 'publish') === 'published',
    summary: roundSummary(visible.filter((r) => r.round === paper.round)),
    history,
    versions: await paperVersions(paper.id, paper),
  })
})

async function coauthorChecks(paper) {
  const { rows } = await pool.query(
    `SELECT c.round, c.draft, c.user_id, u.name, c.decision, c.comment, c.updated_at
     FROM coauthor_checks c JOIN users u ON u.id = c.user_id WHERE c.paper_id = $1 ORDER BY c.round, c.draft, c.updated_at`,
    [paper.id]
  )
  const coauthors = (paper.authors ?? []).slice(1).filter((a) => a.user_id)
  if (!coauthors.length) return []
  const draft = paper.draft ?? 1
  const keys = [...new Set([...rows.map((r) => `${r.round}:${r.draft}`), `${paper.round}:${draft}`])]
    .map((k) => k.split(':').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return keys.map(([round, d]) => ({
    round,
    draft: d,
    current: round === paper.round && d === draft,
    checks: coauthors.map((a) => rows.find((r) => r.round === round && r.draft === d && String(r.user_id) === String(a.user_id))
      ?? { round, draft: d, user_id: a.user_id, name: a.name, decision: null, comment: '' }),
  }))
}

async function notifyPreviousReviewers(db, paperId, title, exceptUserId) {
  await db.query(`
    INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
    SELECT DISTINCT reviewer_id, NULL::int, 'review_request', 'paper', $1::bigint, $2
    FROM peer_reviews WHERE paper_id = $1 AND reviewer_id IS NOT NULL AND reviewer_id <> $3`,
  [paperId, `"${title.slice(0, 300)}" was revised and is ready for another review`, exceptUserId])
}

app.post('/api/papers/:id/coauthor-update', auth, writeLimiter, paperUpload.single('pdf'), async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
  if (!req.file) return res.status(400).json({ error: 'Choose the corrected PDF', field: 'pdf' })
  if (!isPdf(req.file.buffer)) return res.status(400).json({ error: 'The selected file is not a valid PDF', field: 'pdf' })
  if (note.length < 5 || note.length > 2000) return res.status(400).json({ error: 'Tell your co-authors what you changed (5 to 2,000 characters)', field: 'note' })
  const filename = String(req.file.originalname || 'paper.pdf').replace(/\\/g, '/').split('/').at(-1).replace(/[\r\n\0]/g, '').slice(0, 255) || 'paper.pdf'
  const client = await pool.connect()
  let open = false
  try {
    await client.query('BEGIN')
    open = true
    const { rows } = await client.query(
      `SELECT p.id, p.title, p.status, p.round, p.draft, p.authors, u.name FROM papers p JOIN users u ON u.id = p.user_id
       WHERE p.id = $1 AND p.user_id = $2 FOR UPDATE OF p`,
      [req.params.id, req.userId]
    )
    const paper = rows[0]
    const stop = async (status, body) => { await client.query('ROLLBACK'); open = false; return res.status(status).json(body) }
    if (!paper) return await stop(404, { error: 'Paper not found' })
    if (paper.status !== 'coauthor_check') return await stop(409, { error: 'You can upload a corrected PDF only while your co-authors are checking the paper' })
    await client.query(`
      INSERT INTO paper_versions (paper_id, round, draft, title, abstract, pdf_data, pdf_filename, pdf_size, submitted_at)
      SELECT id, round, draft, title, abstract, pdf_data, pdf_filename, pdf_size, CASE WHEN draft > 1 THEN updated_at ELSE COALESCE(resubmitted_at, created_at) END
      FROM papers WHERE id = $1`, [paper.id])
    const { rows: updated } = await client.query(
      `UPDATE papers SET pdf_data = $2, pdf_filename = $3, pdf_size = $4, draft = draft + 1, updated_at = now()
       WHERE id = $1 RETURNING round, draft`,
      [paper.id, req.file.buffer, filename, req.file.size]
    )
    await client.query(
      "INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, 'coauthor_update', $3, $4)",
      [paper.id, req.userId, note, paper.round]
    )
    await client.query(`
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT (a->>'user_id')::int, $3::int, 'coauthor', 'paper', $1::bigint, $2::text
      FROM jsonb_array_elements($4::jsonb) AS a WHERE (a->>'user_id')::int <> $3`,
      [paper.id, `${paper.name} uploaded a corrected PDF of "${paper.title.slice(0, 300)}". Please check it again.`, req.userId, JSON.stringify(paper.authors)]
    )
    await client.query('COMMIT')
    open = false
    refingerprint(paper.id, req.file.buffer)
    res.json(updated[0])
  } catch (err) {
    if (open) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.put('/api/papers/:id/coauthor-check', auth, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const decision = req.body?.decision
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : ''
  if (!['approve', 'changes'].includes(decision)) return res.status(400).json({ error: 'Choose approve or request changes', field: 'decision' })
  if (decision === 'changes' && comment.length < 5) return res.status(400).json({ error: 'Explain what should change (at least 5 characters)', field: 'comment' })
  if (comment.length > 3000) return res.status(400).json({ error: 'Comments must be 3,000 characters or fewer', field: 'comment' })
  const { rows } = await pool.query(
    `SELECT p.id, p.user_id, p.title, p.status, p.round, p.draft, p.authors, u.name AS checker
     FROM papers p, users u WHERE p.id = $1 AND u.id = $2
       AND p.authors @> jsonb_build_array(jsonb_build_object('user_id', $2::int)) AND p.user_id <> $2`,
    [req.params.id, req.userId]
  )
  const paper = rows[0]
  if (!paper) return res.status(404).json({ error: 'Paper not found' })
  if (paper.status !== 'coauthor_check') {
    return res.status(409).json({ error: isOpenForReview(paper.status) ? 'All co-authors already approved this version; it is with the reviewers and moderators' : 'Co-author checks are closed for this paper' })
  }
  await pool.query(
    `INSERT INTO coauthor_checks (paper_id, round, draft, user_id, decision, comment) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (paper_id, round, draft, user_id) DO UPDATE SET decision = EXCLUDED.decision, comment = EXCLUDED.comment, updated_at = now()`,
    [paper.id, paper.round, paper.draft, req.userId, decision, comment]
  )
  await pool.query(
    `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text) VALUES ($1, $2, 'paper_review', 'paper', $3, $4)`,
    [paper.user_id, req.userId, paper.id, `${paper.checker} ${decision === 'approve' ? 'approved' : 'asked for changes to'} "${paper.title.slice(0, 300)}"${decision === 'changes' && comment ? `: ${comment.slice(0, 120)}` : ''}`]
  )
  const coauthorIds = paper.authors.slice(1).map((a) => a.user_id).filter(Boolean)
  const { rows: approvals } = await pool.query(
    `SELECT count(*)::int AS n FROM coauthor_checks WHERE paper_id = $1 AND round = $2 AND draft = $3 AND decision = 'approve' AND user_id = ANY($4::int[])`,
    [paper.id, paper.round, paper.draft, coauthorIds]
  )
  let status = paper.status
  if (approvals[0].n === coauthorIds.length) {
    const moved = await pool.query("UPDATE papers SET status = 'pending', updated_at = now() WHERE id = $1 AND status = 'coauthor_check' RETURNING status", [paper.id])
    if (moved.rowCount) {
      status = 'pending'
      await pool.query("INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, NULL, 'coauthors_approved', '', $2)", [paper.id, paper.round])
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text) VALUES ($1, NULL, 'paper_review', 'paper', $2, $3)`,
        [paper.user_id, paper.id, `All co-authors approved "${paper.title.slice(0, 300)}". It is now waiting for moderator verification.`]
      )
      if (paper.round > 1) await notifyPreviousReviewers(pool, paper.id, paper.title, paper.user_id)
    }
  }
  res.json({ round: paper.round, draft: paper.draft, decision, comment, status, checks: await coauthorChecks({ ...paper, status }) })
})

const PUBLISH_BLOCKED = {
  coauthor_check: 'Your co-authors must approve the PDF, then a moderator must verify the paper before it can be published.',
  pending: 'A moderator must verify and approve this paper before you can publish it.',
  under_review: 'A moderator is verifying this paper. You can publish it once it is approved.',
  revision_requested: 'A moderator asked for changes. Revise and resubmit the paper first.',
  rejected: 'Rejected papers cannot be published.',
  published: 'This paper is already published',
}

app.post('/api/papers/:id/publish', auth, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const result = await inTransaction(async (db) => {
    const { rows } = await db.query(
      'SELECT id, user_id, title, status, round, authors FROM papers WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [req.params.id, req.userId]
    )
    const paper = rows[0]
    if (!paper) return fail({ status: 404, error: 'Paper not found' })
    if (nextStatus(paper.status, 'publish') !== 'published') {
      return fail({ status: 409, error: PUBLISH_BLOCKED[paper.status] ?? 'This paper cannot be published', code: 'not_approved' })
    }
    const { rows: changed } = await db.query(
      `UPDATE papers SET status = 'published', published_at = now(), published_by = $2, updated_at = now()
       WHERE id = $1 RETURNING status, published_at, reviewed_at`,
      [paper.id, req.userId]
    )
    await db.query(
      "INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, 'published', 'Published by the author', $3)",
      [paper.id, req.userId, paper.round]
    )
    await audit(db, req.userId, 'paper.published', 'paper', paper.id, { round: paper.round, from: paper.status })
    await db.query(
      `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
       SELECT (a->>'user_id')::int, $2::int, 'coauthor', 'paper', $1::bigint, $3::text
       FROM jsonb_array_elements($4::jsonb) AS a WHERE a ? 'user_id' AND (a->>'user_id')::int <> $2`,
      [paper.id, req.userId, `Your co-authored paper "${paper.title.slice(0, 300)}" is now published`, JSON.stringify(paper.authors)]
    )
    return { paper: changed[0] }
  })
  if (result.problem) return sendProblem(res, result.problem)
  res.json(result.paper)
})

app.delete('/api/papers/:id', auth, writeLimiter, async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const { rows } = await pool.query(
    `SELECT p.id, p.title, p.status, p.round, p.authors, u.name FROM papers p JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND p.user_id = $2`,
    [req.params.id, req.userId]
  )
  const paper = rows[0]
  if (!paper) return res.status(404).json({ error: 'Paper not found' })
  if (paper.status === 'published') return res.status(409).json({ error: 'Published papers cannot be withdrawn' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
       SELECT (a->>'user_id')::int, $1::int, 'coauthor', 'user', $1::bigint, $2::text
       FROM jsonb_array_elements($3::jsonb) AS a WHERE (a->>'user_id')::int <> $1`,
      [req.userId, `${paper.name} withdrew "${paper.title.slice(0, 300)}"`, JSON.stringify(paper.authors ?? [])]
    )
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       VALUES ($1, 'paper.withdrawn', 'paper', $2::text, jsonb_build_object('title', $3::text, 'status', $4::text, 'round', $5::int))`,
      [req.userId, paper.id, paper.title, paper.status, paper.round]
    )
    await client.query('DELETE FROM papers WHERE id = $1', [paper.id])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  res.status(204).end()
})

app.post('/api/papers/:id/resubmit', auth, writeLimiter, paperUpload.single('pdf'), async (req, res) => {
  if (!isSafeId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
  const client = await pool.connect()
  let open = false
  try {
    await client.query('BEGIN')
    open = true
    const stop = async (status, body) => { await client.query('ROLLBACK'); open = false; return res.status(status).json(body) }
    const { rows } = await client.query('SELECT id, title, status, round, authors FROM papers WHERE id = $1 AND user_id = $2 FOR UPDATE', [req.params.id, req.userId])
    const paper = rows[0]
    if (!paper) return await stop(404, { error: 'Paper not found' })
    if (paper.status !== 'revision_requested') return await stop(409, { error: 'Only papers with requested changes can be resubmitted' })

    const { rows: openRows } = await client.query(`
      SELECT s.id::text AS id FROM review_suggestions s JOIN peer_reviews r ON r.id = s.review_id
      WHERE r.paper_id = $1 AND r.round = $2 AND s.status = 'open'`, [paper.id, paper.round])
    let revision
    let details
    try {
      revision = validateResubmission(req.body ?? {}, openRows.map((r) => r.id))
      details = validatePaperSubmission(req.body ?? {}, req.file, MAX_PDF_BYTES, { requireFile: false })
    } catch (err) {
      if (err.field) return await stop(400, { error: err.message, field: err.field })
      throw err
    }

    await client.query(`
      INSERT INTO paper_versions (paper_id, round, draft, title, abstract, pdf_data, pdf_filename, pdf_size, submitted_at)
      SELECT id, round, draft, title, abstract, pdf_data, pdf_filename, pdf_size, CASE WHEN draft > 1 THEN updated_at ELSE COALESCE(resubmitted_at, created_at) END
      FROM papers WHERE id = $1`, [paper.id])
    for (const answer of revision.responses) {
      await client.query(
        'UPDATE review_suggestions SET status = $2, author_response = $3, responded_at = now() WHERE id = $1',
        [answer.id, answer.status, answer.response]
      )
    }
    const { rows: updated } = await client.query(`
      UPDATE papers SET title = $2, abstract = $3, doi = $4, domain = $5, tags = $6, authors = $7::jsonb,
        additional_notes = $8,
        pdf_data = COALESCE($9, pdf_data), pdf_filename = COALESCE($10, pdf_filename), pdf_size = COALESCE($11, pdf_size),
        round = round + 1, draft = 1, status = $12, resubmitted_at = now(), updated_at = now()
      WHERE id = $1 RETURNING id, title, status, round, resubmitted_at`,
      [paper.id, details.title, details.abstract, details.doi, details.domain, details.tags,
        JSON.stringify(paper.authors.map((author, i) => ({ ...author, affiliation: details.authors[i]?.affiliation ?? author.affiliation }))),
        details.additionalNotes, details.pdfData, details.filename, details.pdfSize,
        paper.authors.length > 1 ? 'coauthor_check' : 'pending']
    )
    const next = updated[0]
    await client.query(
      "INSERT INTO paper_reviews (paper_id, reviewer_id, decision, comment, round) VALUES ($1, $2, 'resubmitted', $3, $4)",
      [paper.id, req.userId, revision.responseLetter, next.round]
    )
    if (next.status === 'pending') await notifyPreviousReviewers(client, paper.id, next.title, req.userId)
    await client.query(`
      INSERT INTO notifications (user_id, actor_id, kind, entity_type, entity_id, text)
      SELECT (a->>'user_id')::int, $3::int, 'coauthor', 'paper', $1::bigint, $2::text
      FROM jsonb_array_elements($4::jsonb) AS a WHERE (a->>'user_id')::int <> $3`,
      [paper.id, `Round ${next.round} of "${next.title.slice(0, 300)}" is ready. Check the new PDF and approve it so it can go back to peer review.`, req.userId, JSON.stringify(paper.authors)]
    )
    await client.query(
      "INSERT INTO audit_logs (actor_id, action, target_type, target_id, details) VALUES ($1, 'paper.resubmitted', 'paper', $2::text, jsonb_build_object('round', $3::int, 'newPdf', $4::boolean))",
      [req.userId, paper.id, next.round, !!details.pdfData]
    )
    await client.query('COMMIT')
    open = false
    if (details.pdfData) refingerprint(paper.id, details.pdfData)
    res.json(next)
  } catch (err) {
    if (open) await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})

app.get('/api/papers/:id/versions/:round/pdf', auth, async (req, res) => {
  const draft = /^\d{1,3}$/.test(String(req.query.draft ?? '1')) ? Number(req.query.draft ?? 1) : 0
  if (!isSafeId(req.params.id) || !/^\d{1,2}$/.test(req.params.round) || !draft) return res.status(404).json({ error: 'Version not found' })
  const { rows } = await pool.query(`
    SELECT v.pdf_data, v.pdf_filename, p.user_id, p.status, p.authors FROM paper_versions v JOIN papers p ON p.id = v.paper_id
    WHERE v.paper_id = $1 AND v.round = $2 AND v.draft = $3`, [req.params.id, req.params.round, draft])
  if (!rows[0] || !canReadPaperPdf(rows[0], req)) return res.status(404).json({ error: 'Version not found' })
  sendPdf(res, rows[0])
})

app.delete('/api/posts/:id', auth, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return res.status(404).json({ error: 'Post not found' })
  const { rows } = await pool.query(
    `WITH d AS (DELETE FROM posts WHERE id = $1 AND (user_id = $2 OR $3) RETURNING id, user_id, image_id),
     di AS (DELETE FROM images WHERE id IN (SELECT image_id FROM d)),
     logged AS (
       INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       SELECT $2, 'post.remove', 'post', d.id::text, jsonb_build_object('authorId', d.user_id)
       FROM d WHERE d.user_id <> $2
     )
     SELECT count(*)::int AS n FROM d`,
    [id, req.userId, isModerator(req)]
  )
  if (!rows[0].n) return res.status(404).json({ error: 'Post not found' })
  res.status(204).end()
})

app.get('/api/images/:id', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end()
  const { rows } = await pool.query('SELECT mime, data FROM images WHERE id = $1', [req.params.id])
  if (!rows[0]) return res.status(404).end()
  res.set({ 'Content-Type': rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
  res.send(rows[0].data)
})

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok' })
  } catch {
    res.status(503).json({ status: 'unavailable' })
  }
})




// ==========================================
// RESEARCH IMPACT & CITATION NETWORK
// ==========================================

// GET: Citation dashboard
  

// GET: Citation dashboard
app.get('/api/citations/dashboard', auth, async (req, res, next) => {
  try {
    const search = typeof req.query.q === 'string'
      ? req.query.q.trim().slice(0, 100)
      : '';

    const searchPattern = `%${search}%`;

    const [
      summary,
      leaders,
      recent,
      monthly,
      network,
      myPapers,
      discoverable
    ] = await Promise.all([

      // 1. Overall citation statistics
      pool.query(`
        SELECT
          COUNT(*)::int AS total_citations,
          COUNT(DISTINCT pc.cited_paper_id)::int AS cited_papers,
          COUNT(DISTINCT pc.citing_paper_id)::int AS citing_papers
        FROM paper_citations pc
        JOIN papers source
          ON source.id = pc.citing_paper_id
          AND source.status = 'published'
        JOIN papers target
          ON target.id = pc.cited_paper_id
          AND target.status = 'published'
      `),

      // 2. Most cited approved papers
      pool.query(`
        SELECT
          target.id,
          target.title,
          target.domain,
          COUNT(pc.id)::int AS citation_count
        FROM papers target
        LEFT JOIN paper_citations pc
          ON pc.cited_paper_id = target.id
        LEFT JOIN papers source
          ON source.id = pc.citing_paper_id
          AND source.status = 'published'
        WHERE target.status = 'published'
        GROUP BY target.id, target.title, target.domain, target.created_at
        ORDER BY citation_count DESC, target.created_at DESC
        LIMIT 10
      `),

      // 3. Recent valid citations
      pool.query(`
        SELECT
          pc.id,
          pc.created_at,
          source.id AS citing_paper_id,
          target.id AS cited_paper_id,
          source.title AS citing_title,
          target.title AS cited_title
        FROM paper_citations pc
        JOIN papers source
          ON source.id = pc.citing_paper_id
          AND source.status = 'published'
        JOIN papers target
          ON target.id = pc.cited_paper_id
          AND target.status = 'published'
        WHERE
          $1 = ''
          OR source.title ILIKE $2
          OR target.title ILIKE $2
        ORDER BY pc.created_at DESC
        LIMIT 50
      `, [search, searchPattern]),

      // 4. Monthly citation activity for the last six months
      pool.query(`
        SELECT
          TO_CHAR(months.month, 'Mon YYYY') AS month,
          COUNT(pc.id) FILTER (
            WHERE source.id IS NOT NULL
              AND target.id IS NOT NULL
          )::int AS citations
        FROM generate_series(
          date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
          date_trunc('month', CURRENT_DATE),
          INTERVAL '1 month'
        ) AS months(month)
        LEFT JOIN paper_citations pc
          ON date_trunc('month', pc.created_at) = months.month
        LEFT JOIN papers source
          ON source.id = pc.citing_paper_id
          AND source.status = 'published'
        LEFT JOIN papers target
          ON target.id = pc.cited_paper_id
          AND target.status = 'published'
        GROUP BY months.month
        ORDER BY months.month
      `),

      // 5. Citation network edges
      pool.query(`
        SELECT
          pc.id,
          pc.citing_paper_id,
          pc.cited_paper_id,
          source.title AS citing_title,
          target.title AS cited_title,
          pc.created_at
        FROM paper_citations pc
        JOIN papers source
          ON source.id = pc.citing_paper_id
          AND source.status = 'published'
        JOIN papers target
          ON target.id = pc.cited_paper_id
          AND target.status = 'published'
        ORDER BY pc.created_at DESC
        LIMIT 60
      `),

      // 6. Current user's own approved papers
      pool.query(`
        SELECT id, title, domain
        FROM papers
        WHERE user_id = $1
          AND status = 'published'
        ORDER BY created_at DESC
      `, [req.userId]),

      // 7. Searchable approved research papers
      pool.query(`
        SELECT id, title, domain
        FROM papers
        WHERE status = 'published'
          AND (
            $1 = ''
            OR title ILIKE $2
            OR abstract ILIKE $2
            OR domain ILIKE $2
          )
        ORDER BY title ASC
        LIMIT 100
      `, [search, searchPattern])

    ]);

    res.json({
      summary: summary.rows[0],
      leaders: leaders.rows,
      recent: recent.rows,
      monthly: monthly.rows,
      network: network.rows,
      myPapers: myPapers.rows,
      discoverable: discoverable.rows
    });

  } catch (err) {
    next(err);
  }
});

// POST: Register a citation
app.post('/api/citations', auth, async (req, res, next) => {
  try {
    const { citingPaperId, citedPaperId } =
      validateCitationInput(req.body ?? {});

    const papers = await pool.query(`
      SELECT id, user_id, status
      FROM papers
      WHERE id = ANY($1::bigint[])
    `, [[citingPaperId, citedPaperId]]);

    const citingPaper = papers.rows.find(
      paper => String(paper.id) === String(citingPaperId)
    );

    const citedPaper = papers.rows.find(
      paper => String(paper.id) === String(citedPaperId)
    );

    if (!citingPaper || !citedPaper ||
        citingPaper.status !== 'published' ||
        citedPaper.status !== 'published') {
      return res.status(404).json({
        error: 'Both papers must exist and be published.'
      });
    }

    if (String(citingPaper.user_id) !== String(req.userId)) {
      return res.status(403).json({
        error: 'You can only register citations from your own papers.'
      });
    }

    const result = await pool.query(`
      INSERT INTO paper_citations
        (citing_paper_id, cited_paper_id, created_by)
      VALUES ($1, $2, $3)
      RETURNING id, citing_paper_id, cited_paper_id, created_at
    `, [citingPaperId, citedPaperId, req.userId]);

    res.status(201).json({
      message: 'Citation registered successfully.',
      citation: result.rows[0]
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'This citation already exists.'
      });
    }

    if (err.status === 400 || err.field) {
      return res.status(400).json({ error: err.message });
    }

    next(err);
  }
});

/* =========================================
   AUTOMATIC PDF CITATION DETECTION
========================================= */

// Scan an author's approved PDF for references to other
// approved papers already available in SNARP.
app.post('/api/papers/:id/scan-references', auth, requireAuthor, async (req, res, next) => {
  try {
    if (!isPgBigId(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found.' });
    }

    const { rows: sourceRows } = await pool.query(
      `SELECT id, user_id, title, status, pdf_data
       FROM papers
       WHERE id = $1`,
      [req.params.id]
    );

    const source = sourceRows[0];

    if (!source) {
      return res.status(404).json({ error: 'Paper not found.' });
    }

    if (String(source.user_id) !== String(req.userId)) {
      return res.status(403).json({
        error: 'You can only scan your own papers.'
      });
    }

    if (source.status !== 'published') {
      return res.status(409).json({
        error: 'Your paper must be published before scanning references.'
      });
    }

    const { rows: approvedPapers } = await pool.query(
      `SELECT p.id, p.title, p.doi
       FROM papers p
       WHERE p.status = 'published'
         AND p.id <> $1
         AND NOT EXISTS (
           SELECT 1
           FROM paper_citations pc
           WHERE pc.citing_paper_id = $1
             AND pc.cited_paper_id = p.id
         )
         AND NOT EXISTS (
           SELECT 1
           FROM citation_suggestions cs
           WHERE cs.citing_paper_id = $1
             AND cs.cited_paper_id = p.id
         )
       ORDER BY p.created_at DESC
       LIMIT 500`,
      [source.id]
    );

    const scan = await extractReferenceMatches(
      source.pdf_data,
      approvedPapers
    );

    let insertedCount = 0;

    for (const match of scan.matches) {
      const inserted = await pool.query(
        `INSERT INTO citation_suggestions (
           citing_paper_id,
           cited_paper_id,
           created_by,
           match_type,
           confidence,
           evidence_text
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (citing_paper_id, cited_paper_id)
         DO NOTHING
         RETURNING id`,
        [
          source.id,
          match.citedPaperId,
          req.userId,
          match.matchType,
          match.confidence,
          match.evidenceText
        ]
      );

      if (inserted.rows[0]) insertedCount++;
    }

    const { rows: suggestions } = await pool.query(
      `SELECT
         cs.id,
         cs.match_type,
         cs.confidence,
         cs.evidence_text,
         cs.created_at,
         source.id AS citing_paper_id,
         source.title AS citing_title,
         target.id AS cited_paper_id,
         target.title AS cited_title
       FROM citation_suggestions cs
       JOIN papers source ON source.id = cs.citing_paper_id
       JOIN papers target ON target.id = cs.cited_paper_id
       WHERE cs.created_by = $1
         AND cs.citing_paper_id = $2
         AND cs.status = 'pending'
         AND source.status = 'published'
         AND target.status = 'published'
       ORDER BY cs.confidence DESC, cs.created_at DESC`,
      [req.userId, source.id]
    );

    res.json({
      message: scan.referenceSectionFound
        ? `${scan.matches.length} possible match(es) found. ${insertedCount} new suggestion(s) added.`
        : scan.message,
      referenceSectionFound: scan.referenceSectionFound,
      matchedCount: scan.matches.length,
      insertedCount,
      suggestions
    });

  } catch (err) {
    next(err);
  }
});


// Get pending citation suggestions for the logged-in author.
app.get('/api/citations/suggestions', auth, requireAuthor, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         cs.id,
         cs.match_type,
         cs.confidence,
         cs.evidence_text,
         cs.created_at,
         source.id AS citing_paper_id,
         source.title AS citing_title,
         target.id AS cited_paper_id,
         target.title AS cited_title
       FROM citation_suggestions cs
       JOIN papers source ON source.id = cs.citing_paper_id
       JOIN papers target ON target.id = cs.cited_paper_id
       WHERE cs.created_by = $1
         AND cs.status = 'pending'
         AND source.user_id = $1
         AND source.status = 'published'
         AND target.status = 'published'
       ORDER BY cs.confidence DESC, cs.created_at DESC
       LIMIT 50`,
      [req.userId]
    );

    res.json({ suggestions: rows });

  } catch (err) {
    next(err);
  }
});


// Accept a detected citation.
// Only now is a real paper_citations record created.
app.post('/api/citations/suggestions/:id/accept', auth, requireAuthor, async (req, res, next) => {
  if (!isPgBigId(req.params.id)) {
    return res.status(404).json({ error: 'Suggestion not found.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT
         cs.id,
         cs.citing_paper_id,
         cs.cited_paper_id,
         source.user_id AS source_owner,
         source.status AS source_status,
         target.status AS target_status
       FROM citation_suggestions cs
       JOIN papers source ON source.id = cs.citing_paper_id
       JOIN papers target ON target.id = cs.cited_paper_id
       WHERE cs.id = $1
         AND cs.created_by = $2
         AND cs.status = 'pending'
       FOR UPDATE OF cs`,
      [req.params.id, req.userId]
    );

    const suggestion = rows[0];

    if (!suggestion) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        error: 'Pending citation suggestion not found.'
      });
    }

    if (
      String(suggestion.source_owner) !== String(req.userId) ||
      suggestion.source_status !== 'published' ||
      suggestion.target_status !== 'published'
    ) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Both papers must remain published and the citing paper must belong to you.'
      });
    }

    const inserted = await client.query(
      `INSERT INTO paper_citations (
         citing_paper_id,
         cited_paper_id,
         created_by
       )
       VALUES ($1, $2, $3)
       ON CONFLICT (citing_paper_id, cited_paper_id)
       DO NOTHING
       RETURNING id`,
      [
        suggestion.citing_paper_id,
        suggestion.cited_paper_id,
        req.userId
      ]
    );

    let citationId = inserted.rows[0]?.id;

    // Handle a citation that was registered manually in the meantime.
    if (!citationId) {
      const existing = await client.query(
        `SELECT id
         FROM paper_citations
         WHERE citing_paper_id = $1
           AND cited_paper_id = $2`,
        [suggestion.citing_paper_id, suggestion.cited_paper_id]
      );

      citationId = existing.rows[0]?.id;
    }

    await client.query(
      `UPDATE citation_suggestions
       SET status = 'accepted',
           citation_id = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [suggestion.id, citationId]
    );

    await client.query('COMMIT');

    res.json({
      message: inserted.rows[0]
        ? 'Detected citation accepted and registered.'
        : 'This citation was already registered.',
      citationId
    });

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});


// Dismiss an incorrect detected citation.
app.post('/api/citations/suggestions/:id/dismiss', auth, requireAuthor, async (req, res, next) => {
  try {
    if (!isPgBigId(req.params.id)) {
      return res.status(404).json({ error: 'Suggestion not found.' });
    }

    const { rows } = await pool.query(
      `UPDATE citation_suggestions cs
       SET status = 'dismissed',
           updated_at = NOW()
       WHERE cs.id = $1
         AND cs.created_by = $2
         AND cs.status = 'pending'
         AND EXISTS (
           SELECT 1
           FROM papers p
           WHERE p.id = cs.citing_paper_id
             AND p.user_id = $2
         )
       RETURNING cs.id`,
      [req.params.id, req.userId]
    );

    if (!rows[0]) {
      return res.status(404).json({
        error: 'Pending suggestion not found.'
      });
    }

    res.json({ message: 'Citation suggestion dismissed.' });

  } catch (err) {
    next(err);
  }
});

// DELETE: Remove a citation registered from your own paper
app.delete('/api/citations/:id', auth, async (req, res, next) => {
  try {
    if (!isPgBigId(req.params.id)) {
      return res.status(404).json({ error: 'Citation not found.' });
    }

    const result = await pool.query(`
      DELETE FROM paper_citations pc
      USING papers p
      WHERE pc.id = $1
        AND p.id = pc.citing_paper_id
        AND p.user_id = $2
      RETURNING pc.id
    `, [req.params.id, req.userId]);

    if (!result.rowCount) {
      return res.status(404).json({
        error: 'Citation not found or you do not have permission to delete it.'
      });
    }

    res.status(204).end();
  } catch (err) {
    next(err);
  }
});


// Story extras from PR #21: close friends, reactions, replies, polls, questions, quizzes, reshares and highlights.
const storyExtrasLimit = (req, res, next) => (req.method === 'GET' ? next() : auth(req, res, () => writeLimiter(req, res, next)))
app.use('/api/stories', storyExtrasLimit, createStoryRouter({ pool, auth, isPgId }))

app.post('/api/webhooks/brevo', async (req, res) => {
  if (!BREVO_WEBHOOK_SECRET) return res.status(404).json({ error: 'Not found' })
  if (!secretMatches(BREVO_WEBHOOK_SECRET, req.query.token ?? req.get('x-webhook-token'))) return res.status(401).json({ error: 'Unauthorized' })
  const events = parseProviderEvents(req.body)
  for (const { event, email, detail } of events) {
    await pool.query('INSERT INTO email_events (email, event, detail) VALUES ($1, $2, $3)', [email, event, detail])
    if (['hard_bounce', 'invalid_email', 'blocked'].includes(event)) {
      await pool.query(
        `INSERT INTO email_suppressions (email, reason, detail) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, detail = EXCLUDED.detail, updated_at = now()`,
        [email, event, detail],
      )
    } else if (event === 'soft_bounce') {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM email_events WHERE email = $1 AND event = 'soft_bounce' AND created_at > now() - make_interval(days => $2)`,
        [email, SOFT_BOUNCE_DAYS],
      )
      if (rows[0].n >= SOFT_BOUNCE_LIMIT) {
        await pool.query("INSERT INTO email_suppressions (email, reason, detail) VALUES ($1, 'soft_bounce', $2) ON CONFLICT (email) DO NOTHING", [email, detail])
      }
    } else if (event === 'spam') {
      await pool.query("INSERT INTO email_suppressions (email, reason, detail) VALUES ($1, 'spam', $2) ON CONFLICT (email) DO NOTHING", [email, detail])
    } else if (event === 'unsubscribed') {
      await pool.query(`UPDATE users SET ${Object.values(OPTIONAL_CATEGORIES).map((column) => `${column} = false`).join(', ')} WHERE lower(email) = $1`, [email])
    }
  }
  if (events.length) log('info', 'email_events_recorded', { count: events.length, kinds: [...new Set(events.map((e) => e.event))] })
  res.json({ ok: true, recorded: events.length })
})

const unsubscribeParams = (req) => ({ ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) })

app.get('/api/email/unsubscribe', async (req, res) => {
  const target = checkUnsubscribe(JWT_SECRET, req.query)
  if (!target) return res.status(400).json({ error: 'This unsubscribe link is not valid.', code: 'invalid' })
  const { rows } = await pool.query(`SELECT ${target.column} AS subscribed FROM users WHERE id = $1`, [target.userId])
  if (!rows[0]) return res.status(404).json({ error: 'This account no longer exists.', code: 'missing' })
  res.json({ category: target.category, subscribed: rows[0].subscribed })
})

app.post('/api/email/unsubscribe', express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
  const params = unsubscribeParams(req)
  const target = checkUnsubscribe(JWT_SECRET, params)
  if (!target) return res.status(400).json({ error: 'This unsubscribe link is not valid.', code: 'invalid' })
  const subscribe = params.subscribe === true || params.subscribe === 'true'
  const { rows } = await pool.query(`UPDATE users SET ${target.column} = $2 WHERE id = $1 RETURNING ${target.column} AS subscribed`, [target.userId, subscribe])
  if (!rows[0]) return res.status(404).json({ error: 'This account no longer exists.', code: 'missing' })
  log('info', subscribe ? 'email_resubscribed' : 'email_unsubscribed', { userId: target.userId, category: target.category })
  res.json({ category: target.category, subscribed: rows[0].subscribed })
})

const siteBase = (req) => (APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')

async function pageMeta(pathname, base) {
  const meta = { url: `${base}${pathname}`, image: `${base}/og-image.png` }
  const route = metaRoute(pathname)
  if (!route || !isPgId(route.id)) return meta
  if (route.kind === 'paper') {
    const { rows } = await pool.query("SELECT title, abstract FROM papers WHERE id = $1 AND status = 'published'", [route.id])
    if (rows[0]) Object.assign(meta, { title: rows[0].title, description: excerpt(rows[0].abstract), type: 'article' })
  } else if (route.kind === 'user') {
    const { rows } = await pool.query(
      `SELECT u.name, u.profile_image_id, COALESCE(up.bio, '') AS bio, COALESCE(up.institution, '') AS institution
       FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id WHERE u.id = $1 AND u.blocked_at IS NULL`,
      [route.id],
    )
    const user = rows[0]
    if (user) {
      Object.assign(meta, { title: user.name, description: excerpt(user.bio || user.institution || `${user.name} on SNARP`), type: 'profile' })
      if (user.profile_image_id) Object.assign(meta, { image: `${base}/api/images/${user.profile_image_id}`, smallImage: true })
    }
  } else if (route.kind === 'post') {
    const { rows } = await pool.query(
      'SELECT p.body, p.image_id, u.name FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND u.blocked_at IS NULL',
      [route.id],
    )
    const post = rows[0]
    if (post) {
      Object.assign(meta, { title: `Post by ${post.name}`, description: excerpt(post.body) || `A post by ${post.name} on SNARP`, type: 'article' })
      if (post.image_id) meta.image = `${base}/api/images/${post.image_id}`
    }
  }
  return meta
}

const metaTagsFor = (pathname, base) => pageMeta(pathname, base)
  .catch((err) => {
    log('error', 'page_meta_failed', { message: err.message })
    return { url: `${base}${pathname}`, image: `${base}/og-image.png` }
  })
  .then(headTags)

app.get('/api/meta', async (req, res) => {
  const path = typeof req.query.path === 'string' && req.query.path.startsWith('/') ? req.query.path.slice(0, 300) : '/'
  res.set('Cache-Control', 'public, max-age=300').json({ tags: await metaTagsFor(path, siteBase(req)) })
})

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

// Older local emails may still point at the API origin. Forward those links to Vite so
// the React route can submit the token to the API.
if (!IS_PRODUCTION && !SERVE_FRONTEND) {
  app.get(['/verify-email', '/reset-password'], (req, res) => {
    let frontendBase = appBase(req)
    try {
      const requestOrigin = `${req.protocol}://${req.get('host')}`
      if (new URL(frontendBase).origin === requestOrigin) frontendBase = 'http://localhost:5173'
    } catch {
      frontendBase = 'http://localhost:5173'
    }
    res.redirect(302, `${frontendBase}${req.originalUrl}`)
  })
}

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(buildRobots(siteBase(req)))
})

app.get('/sitemap.xml', async (req, res) => {
  const [papers, people] = await Promise.all([
    pool.query("SELECT id, updated_at FROM papers WHERE status = 'published' ORDER BY updated_at DESC LIMIT 20000"),
    pool.query(
      `SELECT u.id, GREATEST(u.created_at, max(p.created_at), max(pa.updated_at)) AS updated_at
       FROM users u LEFT JOIN posts p ON p.user_id = u.id LEFT JOIN papers pa ON pa.user_id = u.id AND pa.status = 'published'
       WHERE u.blocked_at IS NULL AND u.role <> 'admin' AND (p.id IS NOT NULL OR pa.id IS NOT NULL)
       GROUP BY u.id ORDER BY u.id LIMIT 20000`,
    ),
  ])
  const entries = [
    { path: '/welcome', priority: 1 },
    { path: '/explore', priority: 0.8 },
    { path: '/articles', priority: 0.8 },
    { path: '/privacy', priority: 0.3 },
    { path: '/terms', priority: 0.3 },
    ...papers.rows.map((row) => ({ path: `/articles/${row.id}`, lastmod: row.updated_at, priority: 0.7 })),
    ...people.rows.map((row) => ({ path: `/users/${row.id}`, lastmod: row.updated_at, priority: 0.5 })),
  ]
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(buildSitemap(siteBase(req), entries))
})

if (SERVE_FRONTEND) {
  app.use(express.static(FRONTEND_DIST, {
    index: false,
    setHeaders: (res, path) => res.set('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'),
  }))
  app.get('/{*splat}', async (req, res) => {
    const [html, tags] = await Promise.all([readFile(join(FRONTEND_DIST, 'index.html'), 'utf8'), metaTagsFor(req.path, siteBase(req))])
    res.set('Cache-Control', 'no-cache').type('html').send(injectTags(html, tags))
  })
}

// Express only treats 4-arg middleware as an error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const error = err.code === 'LIMIT_FILE_SIZE'
      ? (err.field === 'pdf' ? `PDF must be ${Math.floor(MAX_PDF_BYTES / 1024 / 1024)} MB or smaller` : 'Image must be 5 MB or smaller')
      : err.message
    return res.status(400).json({ error, ...(err.field === 'pdf' ? { field: 'pdf' } : {}) })
  }
  log('error', 'request_failed', {
    method: req.method,
    path: req.path,
    status: err.status || 500,
    code: err.code ?? 'unknown',
  })
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' })
})

const server = app.listen(PORT, (err) => {
  if (err) {
    log('error', 'api_listen_failed', { port: PORT, code: err.code ?? 'unknown' })
    if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Stop the other SNARP server or set PORT to a free port.`)
    pool.end().finally(() => process.exit(1))
    return
  }
  log('info', 'api_listening', { port: PORT, poolMax: PG_POOL_MAX, servesFrontend: SERVE_FRONTEND })
  if (REQUIRE_EMAIL_VERIFICATION && IS_PRODUCTION && !APP_URL) {
    log('warn', 'app_url_not_set', { message: `Emailed links point to http://localhost:${PORT}. Set APP_URL to the public address of the site.` })
  }
  if (ON_RENDER && !process.env.TRUST_PROXY?.trim()) log('info', 'trust_proxy_render_default', { hops: 1 })
  if (mailer.configured) {
    const smtp = mailer.provider === 'smtp'
    mailer.verify()
      .then(() => log('info', smtp ? 'smtp_ready' : 'mail_ready', { provider: mailer.provider, message: smtp ? 'SMTP login works; emails will be sent.' : 'Brevo API key works; emails will be sent.' }))
      .catch((err) => log('error', smtp ? 'smtp_login_failed' : 'mail_check_failed', { provider: mailer.provider, code: err.code ?? null, status: err.status ?? null, message: err.message }))
  } else if (mailer.provider !== 'log') {
    log('error', 'mail_not_configured', { provider: mailer.provider, message: mailer.problem })
  }
  if (REQUIRE_EMAIL_VERIFICATION && !mailer.configured) {
    log('warn', 'smtp_not_configured', { message: 'Verification emails are written to this log instead of being sent. Set BREVO_API_KEY (production) or SMTP_URL (local) to send them.' })
  }
})
const docsSocket = attachCollaborationWebSocket(server, collaboration, log)

let shuttingDown = false
const shutdown = (signal) => {
  if (shuttingDown) return
  shuttingDown = true
  log('info', 'shutdown_started', { signal })
  const timeout = setTimeout(() => {
    log('error', 'shutdown_timeout')
    server.closeAllConnections?.()
  }, 15000)
  timeout.unref()
  // Live editors are disconnected first and their unsaved changes written before the database closes.
  flushCollaboration(collaboration, docsSocket).catch((err) => log('error', 'docs_flush_failed', { message: err.message })).finally(() => server.close(async (err) => {
    clearTimeout(timeout)
    try {
      await pool.end()
      log(err ? 'error' : 'info', 'shutdown_complete', err ? { code: err.code ?? 'unknown' } : {})
      if (err) process.exitCode = 1
    } catch (closeError) {
      log('error', 'database_pool_close_failed', { code: closeError.code ?? 'unknown' })
      process.exitCode = 1
    }
  }))
  server.closeIdleConnections?.()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
