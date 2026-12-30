import assert from 'node:assert/strict'
import test from 'node:test'
import { validateProfileCard, validateUiColors } from './customization.js'

test('ui colours keep valid hex values and drop empty ones', () => {
  assert.deepEqual(validateUiColors({ primary: '#1F4E5F', heading: '', secondary: null }), { primary: '#1f4e5f' })
  assert.deepEqual(validateUiColors(null), {})
})

test('ui colours reject bad values', () => {
  assert.throws(() => validateUiColors({ primary: 'red' }), { field: 'primary' })
  assert.throws(() => validateUiColors({ primary: 'url(x)' }), { field: 'primary' })
  assert.throws(() => validateUiColors([]), { field: 'ui_colors' })
})

test('ui colours ignore unknown keys', () => {
  assert.deepEqual(validateUiColors({ primary: '#000000', evil: '#ffffff' }), { primary: '#000000' })
})

test('profile card accepts a full design', () => {
  assert.deepEqual(validateProfileCard({ background: '#FFFFFF', text: '#111111', name: '#222222', button: '#333333', border: '#444444', template: 'banner', shadow: 'soft', radius: 12 }), {
    background: '#ffffff', text: '#111111', name: '#222222', button: '#333333', border: '#444444', template: 'banner', shadow: 'soft', radius: 12,
  })
})

test('profile card rejects bad options', () => {
  assert.throws(() => validateProfileCard({ template: 'neon' }), { field: 'template' })
  assert.throws(() => validateProfileCard({ shadow: 'huge' }), { field: 'shadow' })
  assert.throws(() => validateProfileCard({ radius: 40 }), { field: 'radius' })
  assert.throws(() => validateProfileCard({ radius: 2.5 }), { field: 'radius' })
  assert.throws(() => validateProfileCard({ border: '#12' }), { field: 'border' })
})
