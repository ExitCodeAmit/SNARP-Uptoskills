const LEGACY_DESK_KEY = 'snarp-desk-token'
const SITE_HINT = 'snarp-signed-in'
const DESK_HINT = 'snarp-desk-signed-in'

export const isAdminArea = () => window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')

export const clientHeaders = () => ({ 'X-Snarp-Client': isAdminArea() ? 'desk' : 'web' })

const legacyToken = () => (isAdminArea()
  ? sessionStorage.getItem(LEGACY_DESK_KEY)
  : localStorage.getItem('token') || sessionStorage.getItem('token'))

const forgetLegacyToken = () => {
  if (isAdminArea()) sessionStorage.removeItem(LEGACY_DESK_KEY)
  else { localStorage.removeItem('token'); sessionStorage.removeItem('token') }
}

export const hasSession = () => (isAdminArea()
  ? sessionStorage.getItem(DESK_HINT) === '1'
  : localStorage.getItem(SITE_HINT) === '1') || !!legacyToken()

export const markSignedIn = () => (isAdminArea() ? sessionStorage.setItem(DESK_HINT, '1') : localStorage.setItem(SITE_HINT, '1'))
export const markDeskSignedIn = () => sessionStorage.setItem(DESK_HINT, '1')

export function markSignedOut() {
  forgetLegacyToken()
  if (isAdminArea()) sessionStorage.removeItem(DESK_HINT)
  else localStorage.removeItem(SITE_HINT)
}

let upgrade = null
export function sessionReady() {
  if (upgrade) return upgrade
  const token = legacyToken()
  upgrade = !token ? Promise.resolve() : fetch('/api/auth/cookie', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { ...clientHeaders(), Authorization: `Bearer ${token}` },
  })
    .then((res) => { if (res.ok) markSignedIn() })
    .catch(() => {})
    .finally(forgetLegacyToken)
  return upgrade
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  await sessionReady()
  const signedIn = hasSession()
  const isForm = body instanceof FormData
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...headers,
      ...clientHeaders(),
      ...(!isForm && { 'Content-Type': 'application/json' }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const err = new Error(data?.error || data?.message || 'Could not reach the server. Is the backend running?')
    err.status = res.status
    err.field = data?.field
    err.code = data?.code
    err.data = data
    err.userMessageId = data?.userMessageId
    if (isAdminArea() && (res.status === 401 || data?.code === 'account_blocked' || data?.code === 'mfa_required') && signedIn) {
      window.dispatchEvent(new Event('snarp:desk-signed-out'))
    } else if (data?.code === 'account_blocked') {
      window.dispatchEvent(new CustomEvent('snarp:account-blocked', { detail: data?.error }))
    }
    throw err
  }
  return data
}

export async function apiBlob(path) {
  await sessionReady()
  const res = await fetch(`/api${path}`, { credentials: 'same-origin', headers: clientHeaders() })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const err = new Error(data?.error || 'Could not open this PDF')
    err.status = res.status
    throw err
  }
  return res.blob()
}
