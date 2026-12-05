// Creates the shop owner's login (if it does not exist yet) and gives it access to the shop.
//
// Usage (the env file decides which database is used):
//   OWNER_EMAIL=… OWNER_PASSWORD=… node --env-file=.env.local scripts/create-owner.mjs
//   node --env-file=.env.test.local scripts/create-owner.mjs              # dev / e2e owner (E2E_EMAIL, E2E_PASSWORD)
//   add --reset-password to set a new password on an existing login
//
// Needs DATABASE_URL. Never prints the password.
import { randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import pg from 'pg'

const url = process.env.DATABASE_URL
const email = (process.env.OWNER_EMAIL ?? process.env.E2E_EMAIL ?? '').trim().toLowerCase()
const password = process.env.OWNER_PASSWORD ?? process.env.E2E_PASSWORD ?? ''
const resetPassword = process.argv.includes('--reset-password')

if (!url) throw new Error('DATABASE_URL is required')
if (!email || password.length < 8) throw new Error('Set OWNER_EMAIL and OWNER_PASSWORD (at least 8 characters)')

// The same format as src/server/password.ts: "scrypt$<salt hex>$<hash hex>".
async function hashPassword(plain) {
  const salt = randomBytes(16)
  const hash = await promisify(scrypt)(plain.normalize('NFKC'), salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const { rows } = await client.query('select id from public.app_users where email = $1', [email])
  let userId = rows[0]?.id

  if (!userId) {
    const created = await client.query('insert into public.app_users (email, password_hash) values ($1, $2) returning id', [
      email,
      await hashPassword(password),
    ])
    userId = created.rows[0].id
    console.log(`Created login ${email}`)
  } else if (resetPassword) {
    await client.query('update public.app_users set password_hash = $1 where id = $2', [await hashPassword(password), userId])
    console.log(`Set a new password for ${email}`)
  } else {
    console.log(`Login ${email} already exists (password unchanged)`)
  }

  await client.query(
    `insert into public.shop_members (user_id, role) values ($1, 'owner')
     on conflict (user_id) do update set role = 'owner'`,
    [userId],
  )
  console.log(`${email} is the shop owner (user id ${userId})`)
} finally {
  await client.end()
}
