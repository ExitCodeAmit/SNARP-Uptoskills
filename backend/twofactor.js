import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export const TOTP_STEP_SECONDS = 30
export const TOTP_DIGITS = 6
export const BACKUP_CODE_COUNT = 10
export const TICKET_SECONDS = 5 * 60
export const ISSUER = 'SNARP'
const TICKET_PURPOSE = 'admin-2fa'

export function base32Encode(buffer) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(text) {
  const clean = String(text ?? '').toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let value = 0
  const out = []
  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) throw new Error('Invalid base32 secret')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export const generateSecret = () => base32Encode(randomBytes(20))

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / TOTP_STEP_SECONDS)

export function totpAt(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = digest[digest.length - 1] & 15
  const number = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS
  return String(number).padStart(TOTP_DIGITS, '0')
}

export const cleanCode = (value) => String(value ?? '').replace(/[\s-]/g, '').toLowerCase()

export const isTotpShape = (value) => /^\d{6}$/.test(cleanCode(value))

export function verifyTotp(secret, code, { now = Date.now(), lastStep = null, window = 1 } = {}) {
  const given = cleanCode(code)
  if (!/^\d{6}$/.test(given)) return null
  const step = currentStep(now)
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = step + offset
    if (lastStep != null && candidate <= Number(lastStep)) continue
    const expected = totpAt(secret, candidate)
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return candidate
  }
  return null
}

export function otpauthUrl(secret, account, issuer = ISSUER) {
  const label = encodeURIComponent(`${issuer}:${account}`)
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) })
  return `otpauth://totp/${label}?${params}`
}

export function generateBackupCodes(count = BACKUP_CODE_COUNT) {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(10)
    const chars = Array.from(bytes, (byte) => BACKUP_ALPHABET[byte % BACKUP_ALPHABET.length]).join('')
    return `${chars.slice(0, 5)}-${chars.slice(5)}`
  })
}

export const isBackupShape = (value) => new RegExp(`^[${BACKUP_ALPHABET}]{10}$`).test(cleanCode(value))

export const hashBackupCode = (value) => createHash('sha256').update(`snarp-backup:${cleanCode(value)}`).digest('hex')

const keyFrom = (material) => createHash('sha256').update(`snarp-2fa-key:${material}`).digest()

export function encryptSecret(secret, material) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(material), iv)
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.')
}

export function decryptSecret(stored, material) {
  const [version, iv, tag, body] = String(stored ?? '').split('.')
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unreadable two-step secret')
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(material), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
}

export function createTicket(userId, mode, secret) {
  return jwt.sign({ sub: String(userId), purpose: TICKET_PURPOSE, mode }, secret, { expiresIn: TICKET_SECONDS, jwtid: randomUUID() })
}

export function readTicket(ticket, secret) {
  try {
    const payload = jwt.verify(String(ticket ?? ''), secret, { algorithms: ['HS256'] })
    if (payload.purpose !== TICKET_PURPOSE || !/^\d+$/.test(String(payload.sub)) || !['setup', 'verify'].includes(payload.mode)) return null
    return { userId: payload.sub, mode: payload.mode }
  } catch {
    return null
  }
}

export function ticketUser(ticket) {
  const payload = jwt.decode(String(ticket ?? ''))
  return payload && typeof payload.sub === 'string' ? payload.sub : null
}
