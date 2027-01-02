import assert from 'node:assert/strict'
import test from 'node:test'
import { formatTitle, routeTitle } from './pageTitle.js'

test('routeTitle matches exact pages and detail pages', () => {
  assert.equal(routeTitle('/'), 'Feed')
  assert.equal(routeTitle('/login'), 'Log in')
  assert.equal(routeTitle('/articles'), 'Papers')
  assert.equal(routeTitle('/articles/5'), 'Paper')
  assert.equal(routeTitle('/communities/'), 'Communities')
  assert.equal(routeTitle('/communities/3'), 'Community')
  assert.equal(routeTitle('/reviews/4'), 'Peer review')
  assert.equal(routeTitle('/unknown'), null)
})

test('formatTitle adds the site name', () => {
  assert.equal(formatTitle('Papers'), 'Papers · SNARP')
  assert.equal(formatTitle(null), 'SNARP')
})
