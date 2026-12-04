import { test } from 'node:test'
import assert from 'node:assert/strict'
import { messageBlockedReason, mutedKinds, preferencesProblem } from './settings.js'

test('mutedKinds turns groups into notification kinds', () => {
  assert.deepEqual(mutedKinds(['follows', 'messages']), ['follow', 'message'])
  assert.deepEqual(mutedKinds(['unknown']), [])
  assert.ok(mutedKinds(['likes']).includes('paper_like'))
})

test('preferencesProblem accepts only known values', () => {
  assert.deepEqual(preferencesProblem({ hide_from_leaderboard: true }).update, { hide_from_leaderboard: true })
  assert.deepEqual(preferencesProblem({ muted_notification_groups: ['likes', 'likes'] }).update, { muted_notification_groups: ['likes'] })
  assert.equal(preferencesProblem({ muted_notification_groups: ['papers'] }).field, 'muted_notification_groups')
  assert.equal(preferencesProblem({ muted_notification_groups: 'likes' }).field, 'muted_notification_groups')
  assert.equal(preferencesProblem({ allow_messages_from: 'nobody' }).field, 'allow_messages_from')
  assert.equal(preferencesProblem({ hide_from_leaderboard: 'yes' }).field, 'hide_from_leaderboard')
  assert.equal(preferencesProblem({}).field, 'body')
})

test('messageBlockedReason only blocks when the recipient limits messages to people they follow', async () => {
  const db = (row) => ({ query: async () => ({ rows: row ? [row] : [] }) })
  assert.equal(await messageBlockedReason(db({ name: 'Meera', allow_messages_from: 'everyone', follows_sender: false }), 1, 2), null)
  assert.equal(await messageBlockedReason(db({ name: 'Meera', allow_messages_from: 'following', follows_sender: true }), 1, 2), null)
  assert.match(await messageBlockedReason(db({ name: 'Meera', allow_messages_from: 'following', follows_sender: false }), 1, 2), /Meera only accepts/)
  assert.equal(await messageBlockedReason(db(null), 1, 2), null)
})
