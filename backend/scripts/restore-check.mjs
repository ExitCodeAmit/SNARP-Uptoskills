import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index === -1 ? null : args[index + 1] ?? null
}
const fromDump = option('--from-dump')
const keepDump = option('--keep-dump')
const countsOnly = args.includes('--counts-only')

const sourceUrl = process.env.DATABASE_URL?.trim() || ''
const sourceConfig = sourceUrl ? { connectionString: sourceUrl } : { database: process.env.PGDATABASE || 'snarp' }
const targetUrl = process.env.RESTORE_TARGET_URL?.trim() || sourceUrl
const targetConfig = (database) => {
  if (!targetUrl) return { database }
  const url = new URL(targetUrl)
  url.pathname = `/${encodeURIComponent(database)}`
  return { connectionString: url.toString() }
}

function findTool(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name
  if (process.env.PG_BIN) return join(process.env.PG_BIN, exe)
  if (process.platform === 'win32') {
    const root = 'C:/Program Files/PostgreSQL'
    if (existsSync(root)) {
      const versions = readdirSync(root).filter((v) => existsSync(join(root, v, 'bin', exe))).sort((a, b) => Number(b) - Number(a))
      if (versions.length) return join(root, versions[0], 'bin', exe)
    }
  }
  return name
}

function pgEnv(config) {
  if (!config.connectionString) return { ...process.env, PGDATABASE: config.database }
  const url = new URL(config.connectionString)
  const sslmode = url.searchParams.get('sslmode')
  return {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    ...(sslmode ? { PGSSLMODE: sslmode } : {}),
  }
}

function run(tool, toolArgs, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(findTool(tool), toolArgs, { env, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (err) => reject(new Error(`${tool} could not start (${err.code}). Install the PostgreSQL client tools or set PG_BIN.`)))
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${tool} failed with exit code ${code}: ${stderr.trim().split('\n').slice(-3).join(' ')}`))))
  })
}

async function inventory(client) {
  const { rows: tables } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  )
  const result = {}
  for (const { tablename } of tables) {
    const name = client.escapeIdentifier(tablename)
    const sql = countsOnly
      ? `SELECT count(*)::bigint AS n, NULL AS sum FROM ${name}`
      : `SELECT count(*)::bigint AS n, coalesce(sum(('x' || substr(md5(t::text), 1, 15))::bit(60)::bigint), 0)::numeric AS sum FROM ${name} t`
    const { rows } = await client.query(sql)
    result[tablename] = { rows: Number(rows[0].n), checksum: rows[0].sum }
  }
  const migrations = tables.some((t) => t.tablename === 'schema_migrations')
    ? (await client.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version)
    : []
  return { tables: result, migrations }
}

async function orphanCheck(client) {
  const { rows: keys } = await client.query(`
    SELECT c.conname, c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
      array_agg(a.attname::text ORDER BY k.ord) AS child_cols, array_agg(af.attname::text ORDER BY k.ord) AS parent_cols
    FROM pg_constraint c
    CROSS JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY AS k(child_col, parent_col, ord)
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.child_col
    JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = k.parent_col
    WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
    GROUP BY c.oid, c.conname, c.conrelid, c.confrelid`)
  const found = []
  for (const key of keys) {
    const id = (name) => client.escapeIdentifier(name)
    const notNull = key.child_cols.map((col) => `c.${id(col)} IS NOT NULL`).join(' AND ')
    const match = key.child_cols.map((col, i) => `p.${id(key.parent_cols[i])} = c.${id(col)}`).join(' AND ')
    const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${key.child} c WHERE ${notNull} AND NOT EXISTS (SELECT 1 FROM ${key.parent} p WHERE ${match})`)
    if (rows[0].n) found.push({ ...key, rows: rows[0].n })
  }
  return found
}

const started = Date.now()
const workDir = mkdtempSync(join(tmpdir(), 'snarp-restore-'))
const dumpFile = fromDump ?? keepDump ?? join(workDir, 'snarp.dump')
const scratch = `snarp_restore_check_${Date.now()}`
let source = null
let expected = null
let created = false
let failed = false

try {
  if (!fromDump) {
    source = new pg.Client(sourceConfig)
    await source.connect()
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const { rows } = await source.query('SELECT pg_export_snapshot() AS id')
    console.log('Checking every foreign key for rows that point at missing parents...')
    const orphans = await orphanCheck(source)
    if (orphans.length) {
      for (const o of orphans) console.error(`  ${o.child}(${o.child_cols.join(', ')}) has ${o.rows} row(s) pointing at missing ${o.parent} rows [${o.conname}]`)
      throw new Error('The source database has broken foreign keys, so its backups cannot be restored. Fix or remove those rows first.')
    }
    console.log('Taking a backup with pg_dump from a consistent snapshot...')
    await run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--snapshot=${rows[0].id}`, `--file=${dumpFile}`], pgEnv(sourceConfig))
    console.log('Counting and checksumming every table in the source...')
    expected = await inventory(source)
    await source.query('COMMIT')
  } else if (!existsSync(fromDump)) {
    throw new Error(`Backup file not found: ${fromDump}`)
  }
  console.log(`Backup file: ${(statSync(dumpFile).size / 1024 / 1024).toFixed(1)} MB`)

  const admin = new pg.Client(targetConfig('postgres'))
  await admin.connect()
  await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(scratch)}`)
  created = true
  await admin.end()

  console.log(`Restoring into a throwaway database (${scratch})...`)
  const restoreStart = Date.now()
  await run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', `--dbname=${scratch}`, dumpFile], pgEnv(targetConfig(scratch)))
  const restoreSeconds = ((Date.now() - restoreStart) / 1000).toFixed(1)

  const restoredClient = new pg.Client(targetConfig(scratch))
  await restoredClient.connect()
  const restored = await inventory(restoredClient)
  await restoredClient.end()

  const local = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()
  const problems = []
  if (expected) {
    for (const [table, info] of Object.entries(expected.tables)) {
      const got = restored.tables[table]
      if (!got) problems.push(`${table}: missing after restore`)
      else if (got.rows !== info.rows) problems.push(`${table}: ${info.rows} rows in source, ${got.rows} after restore`)
      else if (!countsOnly && String(got.checksum) !== String(info.checksum)) problems.push(`${table}: contents differ after restore`)
    }
    if (expected.migrations.join() !== restored.migrations.join()) problems.push('schema_migrations differs after restore')
  }
  const missingMigrations = local.filter((version) => !restored.migrations.includes(version))
  if (!restored.migrations.length) problems.push('No schema_migrations table in the backup')

  const tables = Object.entries(restored.tables)
  const totalRows = tables.reduce((sum, [, info]) => sum + info.rows, 0)
  console.log('')
  console.log(`Tables restored: ${tables.length}, rows: ${totalRows.toLocaleString('en')}, restore time: ${restoreSeconds}s`)
  for (const name of ['users', 'papers', 'posts', 'reels', 'stories', 'messages', 'images']) {
    if (restored.tables[name]) console.log(`  ${name.padEnd(10)} ${restored.tables[name].rows.toLocaleString('en')}`)
  }
  console.log(`Latest migration in backup: ${restored.migrations.at(-1) ?? 'none'}`)
  if (missingMigrations.length) console.log(`Note: ${missingMigrations.length} migration(s) in this code are newer than the backup and run on next start.`)
  console.log(expected ? (countsOnly ? 'Compared row counts of every table with the source.' : 'Compared row counts and contents of every table with the source.') : 'Checked an existing backup file (no source to compare with).')

  if (problems.length) {
    failed = true
    console.error('\nRESTORE CHECK FAILED')
    for (const problem of problems) console.error(`  - ${problem}`)
  } else {
    console.log(`\nRESTORE CHECK PASSED in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  }
} catch (err) {
  failed = true
  console.error(`\nRESTORE CHECK FAILED: ${err.message}`)
} finally {
  if (source) await source.end().catch(() => {})
  if (created) {
    const admin = new pg.Client(targetConfig('postgres'))
    await admin.connect().catch(() => {})
    await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(scratch)} WITH (FORCE)`).catch((err) => console.error(`Could not drop ${scratch}: ${err.message}`))
    await admin.end().catch(() => {})
  }
  rmSync(workDir, { recursive: true, force: true })
  if (keepDump && !fromDump) console.log(`Backup kept at ${keepDump}. It contains user data: store it encrypted and never commit it.`)
  process.exitCode = failed ? 1 : 0
}
