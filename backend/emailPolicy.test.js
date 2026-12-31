import assert from 'node:assert/strict'
import test from 'node:test'
import { blocksMessage, checkUnsubscribe, parseProviderEvents, secretMatches, unsubscribeLinks, unsubscribeToken } from './emailPolicy.js'

const SECRET = 'x'.repeat(40)

test('parseProviderEvents reads Brevo payloads', () => {
  assert.deepEqual(parseProviderEvents({ event: 'hard_bounce', email: ' Asha@Example.com ', reason: 'mailbox not found' }), [
    { event: 'hard_bounce', email: 'asha@example.com', detail: 'mailbox not found' },
  ])
  assert.deepEqual(parseProviderEvents([{ event: 'spam', email: 'a@b.co' }, { event: 'delivered', email: 'c@d.co' }, { event: 'blocked', email: 'nope' }]).map((e) => e.event), ['spam'])
  assert.equal(parseProviderEvents({ event: 'softBounce', email: 'a@b.co' })[0].event, 'soft_bounce')
  assert.deepEqual(parseProviderEvents(null), [])
})

test('blocksMessage: bounces block everything, spam blocks optional mail only', () => {
  assert.equal(blocksMessage('hard_bounce', null), true)
  assert.equal(blocksMessage('soft_bounce', 'sign_in_alerts'), true)
  assert.equal(blocksMessage('spam', null), false)
  assert.equal(blocksMessage('spam', 'sign_in_alerts'), true)
  assert.equal(blocksMessage(null, 'sign_in_alerts'), false)
})

test('unsubscribe tokens are tied to user and category', () => {
  const t = unsubscribeToken(SECRET, 7, 'sign_in_alerts')
  assert.deepEqual(checkUnsubscribe(SECRET, { u: '7', c: 'sign_in_alerts', t }), { userId: 7, category: 'sign_in_alerts', column: 'email_sign_in_alerts' })
  assert.equal(checkUnsubscribe(SECRET, { u: '8', c: 'sign_in_alerts', t }), null)
  assert.equal(checkUnsubscribe(SECRET, { u: '7', c: 'password_reset', t }), null)
  assert.equal(checkUnsubscribe(SECRET, { u: '7', c: 'sign_in_alerts', t: `${t}x` }), null)
  assert.equal(checkUnsubscribe('y'.repeat(40), { u: '7', c: 'sign_in_alerts', t }), null)
  assert.equal(checkUnsubscribe(SECRET, {}), null)
})

test('unsubscribeLinks builds the page and one-click URLs', () => {
  const links = unsubscribeLinks('https://snarp.pages.dev', SECRET, 3, 'sign_in_alerts')
  assert.match(links.page, /^https:\/\/snarp\.pages\.dev\/unsubscribe\?u=3&c=sign_in_alerts&t=/)
  assert.match(links.oneClick, /^https:\/\/snarp\.pages\.dev\/api\/email\/unsubscribe\?u=3&/)
})

test('secretMatches needs an exact secret', () => {
  assert.equal(secretMatches('abc123', 'abc123'), true)
  assert.equal(secretMatches('abc123', 'abc124'), false)
  assert.equal(secretMatches('', ''), false)
  assert.equal(secretMatches('abc', undefined), false)
})
