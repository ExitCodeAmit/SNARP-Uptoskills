import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const serverSource = readFileSync(new URL('./server.js', import.meta.url), 'utf8')

function routeMiddleware(method, path) {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = serverSource.match(new RegExp(`app\\.${method}\\('${escaped}'\\s*,\\s*([^\\n]+)`))
  assert.ok(match, `Route ${method.toUpperCase()} ${path} should exist in server.js`)
  return match[1]
}

test('public post and paper read APIs use optionalAuth for guest browsing', () => {
  const publicRoutes = [
    ['get', '/api/posts'],
    ['get', '/api/posts/search'],
    ['get', '/api/posts/:id/comments'],
    ['get', '/api/posts/:id/likes'],
    ['get', '/api/papers/search'],
    ['get', '/api/papers/categories'],
    ['get', '/api/papers/featured'],
    ['get', '/api/papers/past-picks'],
    ['get', '/api/papers/trending-tags'],
    ['get', '/api/papers/:id'],
    ['get', '/api/papers/:id/related'],
    ['get', '/api/papers/:id/comments'],
    ['get', '/api/papers/:id/pdf'],
    ['get', '/api/search/suggest'],
    ['get', '/api/users/search'],
    ['get', '/api/users/:id'],
  ]
  for (const [method, path] of publicRoutes) {
    assert.match(routeMiddleware(method, path), /\boptionalAuth\b/, `${method.toUpperCase()} ${path} must use optionalAuth`)
  }
})

test('engagement and mutation APIs remain strictly protected by auth middleware', () => {
  const protectedRoutes = [
    ['post', '/api/posts'],
    ['patch', '/api/posts/:id'],
    ['delete', '/api/posts/:id'],
    ['put', '/api/posts/:id/like'],
    ['post', '/api/posts/:id/comments'],
    ['delete', '/api/comments/:id'],
    ['post', '/api/posts/:id/report'],
    ['put', '/api/papers/:id/like'],
    ['put', '/api/papers/:id/save'],
    ['post', '/api/papers/:id/comments'],
    ['delete', '/api/paper-comments/:id'],
    ['put', '/api/users/:id/follow'],
    ['post', '/api/saved/items'],
    ['post', '/api/views'],
  ]
  for (const [method, path] of protectedRoutes) {
    const mw = routeMiddleware(method, path)
    assert.match(mw, /\bauth\b/, `${method.toUpperCase()} ${path} must require auth`)
    assert.doesNotMatch(mw, /\boptionalAuth\b/, `${method.toUpperCase()} ${path} must not use optionalAuth`)
  }
})

test('non-published paper PDF access requires authenticated req.userId', () => {
  const match = serverSource.match(/function canReadPaperPdf\(paper, req\)\s*\{[\s\S]*?\n\}/)
  assert.ok(match, 'canReadPaperPdf should be defined')
  assert.match(match[0], /if \(paper\.status === 'published'\) return true/)
  assert.match(match[0], /if \(!req\.userId\) return false/)
})
