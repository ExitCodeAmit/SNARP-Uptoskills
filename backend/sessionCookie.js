export const SITE_COOKIE = 'snarp_session'
export const DESK_COOKIE = 'snarp_desk'
export const CLIENT_HEADER = 'x-snarp-client'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function parseCookies(header) {
  const out = {}
  for (const part of String(header ?? '').split(';')) {
    const index = part.indexOf('=')
    if (index < 1) continue
    const name = part.slice(0, index).trim()
    if (!name || Object.hasOwn(out, name)) continue
    try { out[name] = decodeURIComponent(part.slice(index + 1).trim()) } catch { out[name] = part.slice(index + 1).trim() }
  }
  return out
}

export const clientOf = (req) => {
  const value = String(req.headers[CLIENT_HEADER] ?? '').toLowerCase()
  return value === 'desk' || value === 'web' ? value : null
}

export const cookieNameFor = (req) => (clientOf(req) === 'desk' ? DESK_COOKIE : SITE_COOKIE)

export function readSessionToken(req) {
  const match = String(req.headers.authorization ?? '').match(/^Bearer\s+(.+)$/i)
  if (match) return { token: match[1].trim(), viaCookie: false }
  if (req.headers.authorization) return { token: '', viaCookie: false, malformed: true }
  const token = parseCookies(req.headers.cookie)[cookieNameFor(req)]
  return token ? { token, viaCookie: true } : { token: null, viaCookie: false }
}

export function hasSessionCookie(req) {
  const cookies = parseCookies(req.headers.cookie)
  return Boolean(cookies[SITE_COOKIE] || cookies[DESK_COOKIE])
}

const hostsOf = (value) => String(value ?? '').split(',').map((host) => host.trim().toLowerCase()).filter(Boolean)

export function sameOrigin(req, trustedHosts = []) {
  const source = req.headers.origin || req.headers.referer
  if (!source) return true
  let host
  try {
    host = new URL(source).host.toLowerCase()
  } catch {
    return false
  }
  const allowed = [...hostsOf(req.headers.host), ...hostsOf(req.headers['x-forwarded-host']), ...trustedHosts.map((h) => h.toLowerCase())]
  return allowed.includes(host)
}

export function csrfProblem(req, { trustedHosts = [] } = {}) {
  if (SAFE_METHODS.has(req.method)) return null
  if (req.headers.authorization) return null
  if (!hasSessionCookie(req)) return null
  if (!clientOf(req)) return 'Missing request header. Reload the page and try again.'
  if (!sameOrigin(req, trustedHosts)) return 'This request came from another site and was blocked.'
  return null
}

export function cookieOptions({ secure, maxAgeMs = null }) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api',
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  }
}
