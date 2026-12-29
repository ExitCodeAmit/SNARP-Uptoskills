import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  base32Decode, base32Encode, createTicket, decryptSecret, encryptSecret, generateBackupCodes, generateSecret,
  hashBackupCode, isBackupShape, otpauthUrl, readTicket, totpAt, verifyTotp,
} from './twofactor.js'
import { verifySessionToken } from './session.js'

const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'))

test('base32 round trips', () => {
  const bytes = Buffer.from('hello two-step')
  assert.deepEqual(base32Decode(base32Encode(bytes)), bytes)
  assert.equal(RFC_SECRET, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.equal(generateSecret().length, 32)
})

test('totp matches the RFC 6238 SHA1 vectors', () => {
  assert.equal(totpAt(RFC_SECRET, Math.floor(59 / 30)), '287082')
  assert.equal(totpAt(RFC_SECRET, Math.floor(1111111109 / 30)), '081804')
  assert.equal(totpAt(RFC_SECRET, Math.floor(1234567890 / 30)), '005924')
})

test('verifyTotp allows one step of drift and refuses reuse', () => {
  const now = 1234567890 * 1000
  const step = Math.floor(1234567890 / 30)
  assert.equal(verifyTotp(RFC_SECRET, '005924', { now }), step)
  assert.equal(verifyTotp(RFC_SECRET, '005 924', { now }), step)
  assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 1), { now }), step - 1)
  assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 2), { now }), null)
  assert.equal(verifyTotp(RFC_SECRET, '005924', { now, lastStep: step }), null)
  assert.equal(verifyTotp(RFC_SECRET, 'abcdef', { now }), null)
})

test('backup codes are unique, readable and hashed without formatting', () => {
  const codes = generateBackupCodes()
  assert.equal(codes.length, 10)
  assert.equal(new Set(codes).size, 10)
  for (const code of codes) assert.ok(isBackupShape(code))
  assert.equal(hashBackupCode('abcde-fghjk'), hashBackupCode('ABCDE FGHJK'))
  assert.equal(isBackupShape('123456'), false)
})

test('secrets are encrypted and need the same key to read', () => {
  const stored = encryptSecret(RFC_SECRET, 'key-one')
  assert.ok(!stored.includes(RFC_SECRET))
  assert.equal(decryptSecret(stored, 'key-one'), RFC_SECRET)
  assert.throws(() => decryptSecret(stored, 'key-two'))
})

test('login tickets are not session tokens and session tokens are not tickets', () => {
  const ticket = createTicket(7, 'verify', 'secret')
  assert.deepEqual(readTicket(ticket, 'secret'), { userId: '7', mode: 'verify' })
  assert.equal(readTicket(ticket, 'other'), null)
  assert.throws(() => verifySessionToken(ticket, 'secret'))
})

test('otpauth link names the issuer and account', () => {
  const url = otpauthUrl(RFC_SECRET, 'admin@example.com')
  assert.match(url, /^otpauth:\/\/totp\/SNARP%3Aadmin%40example\.com\?/)
  assert.match(url, /secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ/)
})
