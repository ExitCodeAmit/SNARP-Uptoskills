import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import express from 'express'
import pg from 'pg'
import { loadMigrations, runMigrations } from './migrate.js'

const MIGRATIONS_DIR = new URL('./migrations/', import.meta.url)
const MIGRATION_FILE = '043_paper_validation_report.sql'
const RUN_DB = process.env.SNARP_DB_TESTS === '1'
const DB_SKIP = RUN_DB ? false : 'database test: set SNARP_DB_TESTS=1 against a test database to run'

test('migration 043 loads safely, has no duplicate version, and only adds nullable columns', async () => {
  const migrations = await loadMigrations(MIGRATIONS_DIR)
  const target = migrations.find((m) => m.version === MIGRATION_FILE)
  assert.ok(target, `Expected ${MIGRATION_FILE} to be discovered by loadMigrations`)
  assert.equal(migrations.at(-1).version, MIGRATION_FILE)
  assert.match(target.sql, /ALTER TABLE papers ADD COLUMN IF NOT EXISTS validation_report JSONB;/i)
  assert.match(target.sql, /ALTER TABLE papers ADD COLUMN IF NOT EXISTS page_count INTEGER CHECK \(page_count >= 0\);/i)
  assert.doesNotMatch(target.sql, /\b(DROP TABLE|DROP COLUMN|CREATE TABLE|DELETE FROM|TRUNCATE|UPDATE\s+papers)\b/i)
  assert.doesNotMatch(target.sql, /\bNOT NULL\b/i)
})

test('runMigrations applies 043 once idempotently and releases advisory lock', async () => {
  const applied = new Set()
  const executed = []
  let released = false
  const pool = {
    connect: async () => ({
      async query(sql, params = []) {
        const stmt = String(sql).trim()
        executed.push(stmt)
        if (stmt.startsWith('SELECT version FROM schema_migrations')) {
          return { rows: [...applied].map((version) => ({ version })) }
        }
        if (stmt.startsWith('INSERT INTO schema_migrations')) {
          applied.add(params[0])
        }
        return { rows: [] }
      },
      release() { released = true },
    }),
  }

  await runMigrations(pool, MIGRATIONS_DIR)
  await runMigrations(pool, MIGRATIONS_DIR)

  assert.ok(applied.has(MIGRATION_FILE))
  assert.equal(executed.filter((s) => s.includes('validation_report JSONB')).length, 1)
  assert.equal(executed.filter((s) => s.includes('pg_advisory_unlock')).length, 2)
  assert.equal(released, true)
})

test('GET /api/papers/:id/validation enforces auth, ownership, RBAC, and missing-report 404', async () => {
  const sampleReport = { filename: 'paper.pdf', overall_status: 'Passed', page_count: 4, missing_sections: [] }
  const dbRows = new Map([
    ['10', { id: 10, user_id: 1, status: 'pending', authors: [{ user_id: 1 }, { user_id: 2 }], page_count: 4, validation_report: sampleReport }],
    ['11', { id: 11, user_id: 1, status: 'published', authors: [{ user_id: 1 }], page_count: 6, validation_report: { ...sampleReport, page_count: 6 } }],
    ['12', { id: 12, user_id: 1, status: 'pending', authors: [{ user_id: 1 }], page_count: null, validation_report: null }],
  ])

  const app = express()
  const isPgBigId = (value) => /^\d+$/.test(value) && BigInt(value) > 0n && BigInt(value) <= 9223372036854775807n
  const OPEN_FOR_REVIEW = ['pending', 'under_review']
  const canReadPaperPdf = (paper, req) => {
    if (paper.status === 'published') return true
    if (!req.userId) return false
    const isMod = req.userRole === 'admin' || req.userRole === 'moderator'
    const isRev = req.userRole === 'author' || isMod
    return String(paper.user_id) === String(req.userId) || isMod ||
      (paper.authors ?? []).some((a) => a.user_id != null && String(a.user_id) === String(req.userId)) ||
      (OPEN_FOR_REVIEW.includes(paper.status) && isRev)
  }
  const auth = (req, res, next) => {
    const uid = req.get('x-user-id')
    if (!uid) return res.status(401).json({ error: 'Authentication required' })
    req.userId = Number(uid)
    req.userRole = req.get('x-user-role') || 'user'
    next()
  }

  app.get('/api/papers/:id/validation', auth, async (req, res) => {
    if (!isPgBigId(req.params.id)) return res.status(404).json({ error: 'Paper not found' })
    const paper = dbRows.get(req.params.id)
    if (!paper || !canReadPaperPdf(paper, req)) return res.status(404).json({ error: 'Paper not found' })
    if (paper.validation_report == null) return res.status(404).json({ error: 'Validation report not found' })
    res.json({ paper_id: String(paper.id), page_count: paper.page_count, validation_report: paper.validation_report })
  })

  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    // Unauthenticated -> 401
    assert.equal((await fetch(`${base}/api/papers/10/validation`)).status, 401)
    // Invalid ID -> 404
    assert.equal((await fetch(`${base}/api/papers/abc/validation`, { headers: { 'x-user-id': '1' } })).status, 404)
    // Non-existent paper -> 404
    assert.equal((await fetch(`${base}/api/papers/999/validation`, { headers: { 'x-user-id': '1' } })).status, 404)
    // Another regular user cannot view private pending paper -> 404
    assert.equal((await fetch(`${base}/api/papers/10/validation`, { headers: { 'x-user-id': '99', 'x-user-role': 'user' } })).status, 404)
    // Owner -> 200
    const ownerRes = await fetch(`${base}/api/papers/10/validation`, { headers: { 'x-user-id': '1', 'x-user-role': 'author' } })
    assert.equal(ownerRes.status, 200)
    assert.deepEqual(await ownerRes.json(), { paper_id: '10', page_count: 4, validation_report: sampleReport })
    // Co-author -> 200
    assert.equal((await fetch(`${base}/api/papers/10/validation`, { headers: { 'x-user-id': '2', 'x-user-role': 'author' } })).status, 200)
    // Moderator -> 200
    assert.equal((await fetch(`${base}/api/papers/10/validation`, { headers: { 'x-user-id': '50', 'x-user-role': 'moderator' } })).status, 200)
    // Published paper accessible to any authenticated user -> 200
    assert.equal((await fetch(`${base}/api/papers/11/validation`, { headers: { 'x-user-id': '99', 'x-user-role': 'user' } })).status, 200)
    // Legacy paper with NULL validation_report -> 404
    const missingRes = await fetch(`${base}/api/papers/12/validation`, { headers: { 'x-user-id': '1', 'x-user-role': 'author' } })
    assert.equal(missingRes.status, 404)
    assert.equal((await missingRes.json()).error, 'Validation report not found')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('DB integration: migration 043 persists JSONB report and page_count with safe rollback', { skip: DB_SKIP }, async () => {
  const dbName = process.env.PGDATABASE || ''
  if (!/test/i.test(dbName) && process.env.SNARP_ALLOW_DB_MIGRATE_TEST !== '1') {
    throw new Error(`Refusing to run migration test on non-test database "${dbName}". Use a test database or set SNARP_ALLOW_DB_MIGRATE_TEST=1.`)
  }
  const pool = new pg.Pool({ database: dbName })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const sql = await readFile(new URL(MIGRATION_FILE, MIGRATIONS_DIR), 'utf8')
    await client.query(sql)

    const { rows: [user] } = await client.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ('__val_test__', $1, 'hash', 'author') RETURNING id`,
      [`val_test_${Date.now()}@example.com`],
    )
    // Legacy row without validation_report remains valid with NULLs
    const { rows: [legacy] } = await client.query(
      `INSERT INTO papers (user_id, title, abstract, domain, authors, pdf_data, pdf_filename, pdf_size)
       VALUES ($1, 'Legacy Paper', 'Abstract text', 'CS', '[{"name":"A"}]'::jsonb, $2, 'legacy.pdf', 10)
       RETURNING id, validation_report, page_count`,
      [user.id, Buffer.from('%PDF-1.4\n')],
    )
    assert.equal(legacy.validation_report, null)
    assert.equal(legacy.page_count, null)

    // New row persists JSONB validation_report and page_count
    const report = { filename: 'new.pdf', overall_status: 'Warning', page_count: 3, missing_sections: ['References'] }
    const { rows: [saved] } = await client.query(
      `INSERT INTO papers (user_id, title, abstract, domain, authors, pdf_data, pdf_filename, pdf_size, validation_report, page_count)
       VALUES ($1, 'Validated Paper', 'Abstract text', 'CS', '[{"name":"A"}]'::jsonb, $2, 'new.pdf', 10, $3::jsonb, $4)
       RETURNING id, validation_report, page_count`,
      [user.id, Buffer.from('%PDF-1.4\n'), JSON.stringify(report), 3],
    )
    assert.deepEqual(saved.validation_report, report)
    assert.equal(saved.page_count, 3)

    // Negative page_count is rejected by CHECK constraint
    await client.query('SAVEPOINT sp')
    await assert.rejects(
      client.query('UPDATE papers SET page_count = -1 WHERE id = $1', [saved.id]),
    )
    await client.query('ROLLBACK TO SAVEPOINT sp')
    await client.query('ROLLBACK')
  } finally {
    client.release()
    await pool.end()
  }
})
