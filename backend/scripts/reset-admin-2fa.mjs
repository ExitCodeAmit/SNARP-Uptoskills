import pg from 'pg'

const email = String(process.argv[2] ?? '').trim().toLowerCase()
if (!email) {
  console.error('Usage: npm run reset-admin-2fa -- <email>')
  process.exit(1)
}

const client = new pg.Client(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : { database: process.env.PGDATABASE || 'snarp' })
await client.connect()
try {
  await client.query('BEGIN')
  const { rows } = await client.query('SELECT id, name, role, totp_secret FROM users WHERE email = $1 FOR UPDATE', [email])
  const user = rows[0]
  if (!user) {
    await client.query('ROLLBACK')
    console.error(`No account uses ${email}.`)
    process.exitCode = 1
  } else if (!user.totp_secret) {
    await client.query('ROLLBACK')
    console.log(`${user.name} has no two-step sign-in set up. Nothing changed.`)
  } else {
    await client.query('UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = $1', [user.id])
    await client.query('DELETE FROM admin_backup_codes WHERE user_id = $1', [user.id])
    await client.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [user.id])
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, actor_role)
       VALUES (NULL, 'admin.2fa_reset', 'user', $1::text, jsonb_build_object('source', 'cli'), 'system')`,
      [user.id]
    )
    await client.query('COMMIT')
    console.log(`Two-step sign-in was reset for ${user.name} (${email}) and all their sessions were signed out. They will scan a new code at the next desk sign-in.`)
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  throw err
} finally {
  await client.end()
}
