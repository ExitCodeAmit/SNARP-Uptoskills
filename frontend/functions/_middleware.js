const PROXIED = (pathname) => pathname.startsWith('/api/') || pathname === '/collaboration' || pathname === '/robots.txt' || pathname === '/sitemap.xml'

const forwardHeaders = (request, url) => {
  const headers = new Headers(request.headers)
  headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') ?? '')
  headers.set('X-Forwarded-Host', url.host)
  headers.set('X-Forwarded-Proto', 'https')
  return headers
}

const isPage = (request, url) => request.method === 'GET' && !url.pathname.startsWith('/assets/') && !/\.[a-z0-9]+$/i.test(url.pathname)

async function withMeta(request, url, env, response) {
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('text/html')) return response
  try {
    const metaUrl = new URL(`/api/meta?path=${encodeURIComponent(url.pathname)}`, env.BACKEND_URL)
    const meta = await fetch(metaUrl, { headers: forwardHeaders(request, url) })
    if (!meta.ok) return response
    const { tags } = await meta.json()
    const html = (await response.text())
      .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
      .replace(/<(meta|link)\b[^>]*\bdata-seo\b[^>]*>\s*/gi, '')
      .replace(/<\/head>/i, `    ${tags}\n  </head>`)
    const headers = new Headers(response.headers)
    headers.delete('content-length')
    headers.set('Cache-Control', 'no-cache')
    return new Response(html, { status: response.status, headers })
  } catch {
    return response
  }
}

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url)
  if (!env.BACKEND_URL) return PROXIED(url.pathname) ? new Response('BACKEND_URL is not set', { status: 500 }) : next()
  if (PROXIED(url.pathname)) {
    const target = new URL(url.pathname + url.search, env.BACKEND_URL)
    return fetch(target, { method: request.method, headers: forwardHeaders(request, url), body: request.body, redirect: 'manual' })
  }
  const response = await next()
  return isPage(request, url) ? withMeta(request, url, env, response) : response
}
