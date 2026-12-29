import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanUrl, reportActionProblem, shouldSuspend, SUSPENSION_THRESHOLD, validateReport } from './contentReports.js'

const good = { category: 'pdf_copied', description: 'This is my PDF uploaded again without credit.' }

test('validateReport accepts a full report and tidies links', () => {
  const { value, problem } = validateReport({ ...good, originalUrl: 'https://example.org/my-paper', links: JSON.stringify(['https://a.example/x', 'https://a.example/x', '']) })
  assert.equal(problem, undefined)
  assert.equal(value.category, 'pdf_copied')
  assert.equal(value.originalUrl, 'https://example.org/my-paper')
  assert.deepEqual(value.links, ['https://a.example/x'])
})

test('validateReport rejects bad input', () => {
  assert.equal(validateReport({ ...good, category: 'spam' }).problem.field, 'category')
  assert.equal(validateReport({ ...good, description: 'short' }).problem.field, 'description')
  assert.equal(validateReport({ ...good, originalUrl: 'javascript:alert(1)' }).problem.field, 'originalUrl')
  assert.equal(validateReport({ ...good, links: '{bad json' }).problem.field, 'links')
  assert.equal(validateReport({ ...good, links: ['https://a.example/1', 'https://a.example/2', 'https://a.example/3', 'https://a.example/4'] }).problem.field, 'links')
})

test('cleanUrl only allows web links', () => {
  assert.equal(cleanUrl('ftp://x.example').error, 'Links must start with http:// or https://')
  assert.equal(cleanUrl('').value, null)
  assert.equal(cleanUrl('https://x.example/a b').value, 'https://x.example/a%20b')
})

const report = (status, extra = {}) => ({ id: 1, status, reported_by: 10, post_author_id: 20, ...extra })

test('reportActionProblem follows the status rules', () => {
  assert.equal(reportActionProblem({ report: report('pending'), action: 'review', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(reportActionProblem({ report: report('under_review'), action: 'verify', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(reportActionProblem({ report: report('verified'), action: 'remove', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }), null)
  assert.equal(reportActionProblem({ report: report('rejected'), action: 'verify', actorId: 30, actorRole: 'moderator', ownerRole: 'user' }).status, 409)
  assert.equal(reportActionProblem({ report: report('verified'), action: 'reject', actorId: 30, actorRole: 'admin', ownerRole: 'user' }).status, 409)
  assert.equal(reportActionProblem({ report: report('pending'), action: 'delete', actorId: 30, actorRole: 'admin', ownerRole: 'user' }).status, 400)
})

test('reportActionProblem blocks conflicts of interest', () => {
  assert.equal(reportActionProblem({ report: report('pending'), action: 'verify', actorId: 10, actorRole: 'admin', ownerRole: 'user' }).status, 403)
  assert.equal(reportActionProblem({ report: report('pending'), action: 'verify', actorId: 20, actorRole: 'admin', ownerRole: 'user' }).status, 403)
  assert.equal(reportActionProblem({ report: report('pending'), action: 'verify', actorId: 30, actorRole: 'moderator', ownerRole: 'moderator' }).status, 403)
  assert.equal(reportActionProblem({ report: report('pending'), action: 'verify', actorId: 30, actorRole: 'admin', ownerRole: 'moderator' }), null)
})

test('shouldSuspend needs the threshold, skips admins and suspended accounts', () => {
  assert.equal(SUSPENSION_THRESHOLD, 5)
  assert.equal(shouldSuspend({ verifiedReporters: 4, role: 'user', blockedAt: null }), false)
  assert.equal(shouldSuspend({ verifiedReporters: 5, role: 'user', blockedAt: null }), true)
  assert.equal(shouldSuspend({ verifiedReporters: 9, role: 'admin', blockedAt: null }), false)
  assert.equal(shouldSuspend({ verifiedReporters: 5, role: 'author', blockedAt: new Date() }), false)
})
