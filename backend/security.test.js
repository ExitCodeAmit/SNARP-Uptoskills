import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isNewSignIn, networkOf, normalizeIp } from './security.js'

const chromeWin = 'Chrome on Windows'
const safariIos = 'Safari on iOS'

test('networkOf groups addresses by /24 or /64', () => {
  assert.equal(normalizeIp('::ffff:203.0.113.9'), '203.0.113.9')
  assert.equal(networkOf('203.0.113.9'), '203.0.113.0/24')
  assert.equal(networkOf('::ffff:203.0.113.200'), '203.0.113.0/24')
  assert.equal(networkOf('2001:db8:85a3:8d3:1319:8a2e:370:7348'), '2001:db8:85a3:8d3::/64')
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(networkOf(''), '')
})

test('isNewSignIn alerts only for a device and network pair not seen before', () => {
  const seen = [{ device: chromeWin, network: '203.0.113.0/24' }]
  assert.equal(isNewSignIn({ device: chromeWin, network: '203.0.113.0/24' }, []), false)
  assert.equal(isNewSignIn({ device: chromeWin, network: '203.0.113.0/24' }, seen), false)
  assert.equal(isNewSignIn({ device: chromeWin, network: '198.51.100.0/24' }, seen), true)
  assert.equal(isNewSignIn({ device: safariIos, network: '203.0.113.0/24' }, seen), true)
  assert.equal(isNewSignIn({ device: chromeWin, network: '198.51.100.0/24' }, [{ device: chromeWin, network: '' }]), false)
})
