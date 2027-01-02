export const SITE_NAME = 'SNARP'
export const DEFAULT_DESCRIPTION = 'Post updates, publish peer-reviewed papers and grow with communities of students and researchers.'

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])

export function excerpt(value, max = 180) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`
}

const ROUTES = [
  { kind: 'paper', pattern: /^\/articles\/(\d+)\/?$/ },
  { kind: 'user', pattern: /^\/users\/(\d+)\/?$/ },
  { kind: 'post', pattern: /^\/post\/(\d+)\/?$/ },
]

export function metaRoute(pathname) {
  for (const { kind, pattern } of ROUTES) {
    const match = pattern.exec(String(pathname ?? ''))
    if (match) return { kind, id: match[1] }
  }
  return null
}

export function headTags(meta) {
  const title = meta.title ? `${meta.title} · ${SITE_NAME}` : SITE_NAME
  const description = meta.description || DEFAULT_DESCRIPTION
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" data-seo />`,
    `<meta property="og:site_name" content="${SITE_NAME}" data-seo />`,
    `<meta property="og:type" content="${escapeHtml(meta.type || 'website')}" data-seo />`,
    `<meta property="og:title" content="${escapeHtml(title)}" data-seo />`,
    `<meta property="og:description" content="${escapeHtml(description)}" data-seo />`,
    meta.url && `<meta property="og:url" content="${escapeHtml(meta.url)}" data-seo />`,
    meta.url && `<link rel="canonical" href="${escapeHtml(meta.url)}" data-seo />`,
    meta.image && `<meta property="og:image" content="${escapeHtml(meta.image)}" data-seo />`,
    `<meta name="twitter:card" content="${meta.image && !meta.smallImage ? 'summary_large_image' : 'summary'}" data-seo />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" data-seo />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" data-seo />`,
    meta.image && `<meta name="twitter:image" content="${escapeHtml(meta.image)}" data-seo />`,
  ]
  return tags.filter(Boolean).join('\n    ')
}

export function injectTags(html, tags) {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<(meta|link)\b[^>]*\bdata-seo\b[^>]*>\s*/gi, '')
    .replace(/<\/head>/i, `    ${tags}\n  </head>`)
}

export const injectMeta = (html, meta) => injectTags(html, headTags(meta))

const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (c) => XML_ESCAPES[c])
const day = (value) => {
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null
}

export function buildSitemap(base, entries) {
  const urls = entries.map(({ path, lastmod, priority }) => {
    const parts = [`<loc>${escapeXml(`${base}${path}`)}</loc>`]
    const modified = day(lastmod)
    if (modified) parts.push(`<lastmod>${modified}</lastmod>`)
    if (priority != null) parts.push(`<priority>${Number(priority).toFixed(1)}</priority>`)
    return `  <url>${parts.join('')}</url>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

export const PRIVATE_PATHS = ['/admin', '/api/', '/settings', '/messages', '/notifications', '/collections', '/saved', '/submit', '/my-submissions', '/reviews', '/moderator', '/docs', '/verify-email', '/reset-password', '/unsubscribe']

export function buildRobots(base) {
  return ['User-agent: *', 'Allow: /', ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`), '', `Sitemap: ${base}/sitemap.xml`, ''].join('\n')
}
