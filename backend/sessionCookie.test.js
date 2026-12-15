import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cookieNameFor, csrfProblem, parseCookies, readSessionToken } from './sessionCookie.js'

const req = (headers = {}, method = 'POST') => ({ method, headers: { host: 'snarp.test', ...headers } })

test('parseCookies reads names and values', () => {
  assert.deepEqual(parseCookies('a=1; snarp_session=abc%2Edef; bad; =x'), { a: '1', snarp_session: 'abc.def' })
  assert.deepEqual(parseCookies(undefined), {})
})

test('readSessionToken prefers the bearer header and picks the desk cookie for desk requests', () => {
  assert.deepEqual(readSessionToken(req({ authorization: 'Bearer t1', cookie: 'snarp_session=c1' })), { token: 't1', viaCookie: false })
  assert.deepEqual(readSessionToken(req({ cookie: 'snarp_session=c1; snarp_desk=d1' })), { token: 'c1', viaCookie: true })
  assert.deepEqual(readSessionToken(req({ cookie: 'snarp_session=c1; snarp_desk=d1', 'x-snarp-client': 'desk' })), { token: 'd1', viaCookie: true })
  assert.equal(readSessionToken(req({ authorization: 'Basic x' })).malformed, true)
  assert.equal(readSessionToken(req({})).token, null)
  assert.equal(cookieNameFor(req({ 'x-snarp-client': 'web' })), 'snarp_session')
})

test('csrfProblem blocks cookie requests without the client header or from another site', () => {
  const cookie = 'snarp_session=c1'
  assert.equal(csrfProblem(req({ cookie }, 'GET')), null)
  assert.equal(csrfProblem(req({ cookie, authorization: 'Bearer t' })), null)
  assert.equal(csrfProblem(req({})), null)
  assert.match(csrfProblem(req({ cookie })), /header/)
  assert.match(csrfProblem(req({ cookie, 'x-snarp-client': 'web', origin: 'https://evil.example' })), /another site/)
  assert.equal(csrfProblem(req({ cookie, 'x-snarp-client': 'web', origin: 'https://snarp.test' })), null)
  assert.equal(csrfProblem(req({ cookie, 'x-snarp-client': 'web' })), null)
})
