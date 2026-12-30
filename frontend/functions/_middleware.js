const PROXIED = (pathname) => pathname.startsWith('/api/') || pathname === '/collaboration'

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url)
  if (!PROXIED(url.pathname)) return next()
  if (!env.BACKEND_URL) return new Response('BACKEND_URL is not set', { status: 500 })
  const target = new URL(url.pathname + url.search, env.BACKEND_URL)
  const headers = new Headers(request.headers)
  headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') ?? '')
  headers.set('X-Forwarded-Host', url.host)
  headers.set('X-Forwarded-Proto', 'https')
  return fetch(target, { method: request.method, headers, body: request.body, redirect: 'manual' })
}
