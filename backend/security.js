export const NEW_SIGNIN_LOOKBACK_DAYS = 90
export const FAILED_ALERT_THRESHOLD = 5
export const TWO_STEP_ALERT_THRESHOLD = 3
export const LOGIN_EVENT_KINDS = ['login', 'login_failed', 'desk_login', 'desk_failed', 'two_step_failed', 'new_sign_in', 'rate_limited']

export function normalizeIp(ip) {
  const value = String(ip ?? '').trim()
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)
  return mapped ? mapped[1] : value
}

export function networkOf(ip) {
  const value = normalizeIp(ip)
  if (/^\d+\.\d+\.\d+\.\d+$/.test(value)) return `${value.split('.').slice(0, 3).join('.')}.0/24`
  if (value.includes(':')) {
    const [head] = value.split('::')
    const groups = head.split(':').filter(Boolean)
    while (groups.length < 4) groups.push('0')
    return `${groups.slice(0, 4).join(':')}::/64`
  }
  return ''
}

export function isNewSignIn(current, previous) {
  if (!previous.length) return false
  return !previous.some((seen) => seen.device === current.device
    && (!seen.network || !current.network || seen.network === current.network))
}
