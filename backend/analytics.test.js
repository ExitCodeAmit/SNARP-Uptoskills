import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAnalyticsFilters } from './analytics.js'

test('analytics filters default to the full published dataset', () => {
  assert.deepEqual(parseAnalyticsFilters({}), { year: null, month: null, topic: '', author: '' })
})

test('analytics filters trim and parse valid values', () => {
  assert.deepEqual(
    parseAnalyticsFilters({ year: ' 2025 ', month: ' 6 ', topic: ' Machine Learning ', author: 'user:42' }),
    { year: 2025, month: 6, topic: 'Machine Learning', author: 'user:42' }
  )
})

test('analytics filters accept normalized author-name keys', () => {
  assert.deepEqual(
    parseAnalyticsFilters({ author: 'name:ada lovelace' }),
    { year: null, month: null, topic: '', author: 'name:ada lovelace' }
  )
})

test('analytics filters reject malformed values and duplicate parameters', () => {
  for (const query of [
    { year: '20x5' },
    { year: '1800' },
    { month: '13' },
    { month: '0' },
    { topic: ['AI'] },
    { author: 'unknown:42' },
    { author: 'name:' },
  ]) {
    assert.throws(() => parseAnalyticsFilters(query), { status: 400 })
  }
})
