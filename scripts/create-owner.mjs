// Creates the shop owner's login (if it does not exist yet) and gives it access to the shop.
//
// Usage (the env file decides which Supabase project is used):
//   node --env-file=.env.test.local scripts/create-owner.mjs              # dev / e2e owner (E2E_EMAIL, E2E_PASSWORD)
//   OWNER_EMAIL=… OWNER_PASSWORD=… node --env-file=.env.local scripts/create-owner.mjs
//   add --reset-password to set a new password on an existing login
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Never prints the password.
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const email = (process.env.OWNER_EMAIL ?? process.env.E2E_EMAIL ?? '').trim().toLowerCase()
const password = process.env.OWNER_PASSWORD ?? process.env.E2E_PASSWORD ?? ''
const resetPassword = process.argv.includes('--reset-password')

if (!url || !serviceKey) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
if (!email || password.length < 8) throw new Error('Set OWNER_EMAIL and OWNER_PASSWORD (at least 8 characters)')

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

async function findUser() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const user = data.users.find((u) => u.email?.toLowerCase() === email)
    if (user || data.users.length < 200) return user ?? null
  }
}

let user = await findUser()
if (!user) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  user = data.user
  console.log(`Created login ${email}`)
} else if (resetPassword) {
  const { error } = await admin.auth.admin.updateUserById(user.id, { password })
  if (error) throw error
  console.log(`Set a new password for ${email}`)
} else {
  console.log(`Login ${email} already exists (password unchanged)`)
}

const { error: memberError } = await admin.from('shop_members').upsert({ user_id: user.id, role: 'owner' })
if (memberError) throw memberError
console.log(`${email} is the shop owner (user id ${user.id})`)
