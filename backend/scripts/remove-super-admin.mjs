import pg from 'pg'

const email = String(process.argv[2] ?? '').trim().toLowerCase()
if (!email) {
  console.error('Usage: npm run remove-super-admin -- <email>')
  process.exit(1)
}

const client = new pg.Client(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : { database: process.env.PGDATABASE || 'snarp' })
await client.connect()
try {
  await client.query('BEGIN')
  const { rows } = await client.query(
    'SELECT id, name, role FROM users WHERE email = $1 FOR UPDATE',
    [email]
  )
  const user = rows[0]
  let problem = null
  if (!user) problem = `No account uses ${email}.`
  else if (user.role !== 'admin') problem = `${user.name} (${email}) is not a Super Admin (role: ${user.role}). Nothing changed.`
  if (problem) {
    await client.query('ROLLBACK')
    console.error(problem)
    process.exitCode = user && user.role !== 'admin' ? 0 : 1
  } else {
    await client.query("UPDATE users SET role = 'user' WHERE id = $1", [user.id])
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, actor_role)
       VALUES (NULL, 'user.role_changed', 'user', $1::text, jsonb_build_object('from', $2::text, 'to', 'user', 'source', 'cli'), 'system')`,
      [user.id, user.role]
    )
    await client.query('COMMIT')
    console.log(`${user.name} (${email}) is no longer a Super Admin. Have them sign out and back in for the change to take effect.`)
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  throw err
} finally {
  await client.end()
}
