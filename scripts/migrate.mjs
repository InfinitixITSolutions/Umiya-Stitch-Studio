// Applies the SQL files in db/migrations to the database in DATABASE_URL, in order.
// Each file runs once (recorded in schema_migrations) and inside its own transaction.
//
// Usage: node --env-file=.env.local scripts/migrate.mjs
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set (see .env.example)')

const dir = path.join(import.meta.dirname, '..', 'db', 'migrations')
const files = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort()

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  await client.query('create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  const { rows } = await client.query('select name from public.schema_migrations')
  const applied = new Set(rows.map((row) => row.name))

  for (const file of files) {
    if (applied.has(file)) continue
    const sql = await readFile(path.join(dir, file), 'utf8')
    await client.query('begin')
    try {
      await client.query(sql)
      await client.query('insert into public.schema_migrations (name) values ($1)', [file])
      await client.query('commit')
      console.log(`applied ${file}`)
    } catch (error) {
      await client.query('rollback')
      throw new Error(`${file} failed: ${error.message}`)
    }
  }
  console.log('database is up to date')
} finally {
  await client.end()
}
