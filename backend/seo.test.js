import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRobots, buildSitemap, excerpt, injectMeta, metaRoute } from './seo.js'

const TEMPLATE = `<!doctype html>
<html><head>
    <meta charset="UTF-8" />
    <title>SNARP</title>
    <meta name="description" content="old" data-seo />
    <meta property="og:title" content="old" data-seo />
  </head><body><div id="root"></div></body></html>`

test('metaRoute recognises shareable pages only', () => {
  assert.deepEqual(metaRoute('/articles/12'), { kind: 'paper', id: '12' })
  assert.deepEqual(metaRoute('/users/5/'), { kind: 'user', id: '5' })
  assert.deepEqual(metaRoute('/post/9'), { kind: 'post', id: '9' })
  assert.equal(metaRoute('/articles/12/edit'), null)
  assert.equal(metaRoute('/articles/abc'), null)
  assert.equal(metaRoute('/settings'), null)
})

test('injectMeta replaces the defaults and escapes values', () => {
  const html = injectMeta(TEMPLATE, { title: 'Graphs <b>& "proteins"', description: 'A study', url: 'https://snarp.pages.dev/articles/1', image: 'https://snarp.pages.dev/og-image.png', type: 'article' })
  assert.equal((html.match(/<title>/g) ?? []).length, 1)
  assert.match(html, /<title>Graphs &lt;b&gt;&amp; &quot;proteins&quot; · SNARP<\/title>/)
  assert.doesNotMatch(html, /content="old"/)
  assert.match(html, /property="og:type" content="article"/)
  assert.match(html, /property="og:image" content="https:\/\/snarp\.pages\.dev\/og-image\.png"/)
  assert.match(html, /name="twitter:card" content="summary_large_image"/)
  assert.match(html, /<link rel="canonical" href="https:\/\/snarp\.pages\.dev\/articles\/1"/)
  assert.ok(html.indexOf('og:title') < html.indexOf('</head>'))
})

test('injectMeta falls back to site defaults', () => {
  const html = injectMeta(TEMPLATE, {})
  assert.match(html, /<title>SNARP<\/title>/)
  assert.match(html, /name="description" content="Post updates/)
  assert.doesNotMatch(html, /og:image/)
})

test('excerpt trims on a word boundary', () => {
  assert.equal(excerpt('  short   text '), 'short text')
  const long = excerpt('word '.repeat(80), 40)
  assert.ok(long.length <= 40)
  assert.ok(long.endsWith('…'))
})

test('sitemap lists absolute, escaped URLs', () => {
  const xml = buildSitemap('https://snarp.pages.dev', [
    { path: '/', priority: 1 },
    { path: '/articles/3', lastmod: '2026-12-20T10:00:00Z' },
    { path: '/search?q=a&b', lastmod: 'nonsense' },
  ])
  assert.match(xml, /<loc>https:\/\/snarp\.pages\.dev\/<\/loc><priority>1\.0<\/priority>/)
  assert.match(xml, /<lastmod>2026-12-20<\/lastmod>/)
  assert.match(xml, /q=a&amp;b/)
  assert.equal((xml.match(/<url>/g) ?? []).length, 3)
})

test('robots blocks private areas and points to the sitemap', () => {
  const txt = buildRobots('https://snarp.pages.dev')
  assert.match(txt, /^User-agent: \*/)
  assert.match(txt, /Disallow: \/admin/)
  assert.match(txt, /Disallow: \/api\//)
  assert.match(txt, /Sitemap: https:\/\/snarp\.pages\.dev\/sitemap\.xml/)
})
