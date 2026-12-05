'use server'

import { cookies } from 'next/headers'
import { redirect, RedirectType } from 'next/navigation'
import { z } from 'zod'
import { fail, fieldErrorsOf, type ActionResult } from '@/lib/action-result'
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session'
import { createServiceDb } from '@/server/db'
import { UNKNOWN_USER_HASH, verifyPassword } from '@/server/password'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter the email address you log in with.'),
  password: z.string().min(1, 'Enter your password.'),
})

/** Wrong passwords allowed per email in the last 10 minutes. */
const MAX_FAILURES = 5

/** Only same-site paths, so a crafted link cannot send the owner to another website after logging in. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === 'string' ? value : ''
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/'
}

export async function signIn(_prev: ActionResult<null> | null, form: FormData): Promise<ActionResult<null>> {
  const parsed = loginSchema.safeParse({ email: form.get('email'), password: form.get('password') })
  if (!parsed.success) return fail('Check the highlighted fields.', fieldErrorsOf(parsed.error.issues))
  const { email, password } = parsed.data

  const db = createServiceDb()
  let userId: string
  try {
    const [{ failures }] = await db.query<{ failures: number }>(
      `select count(*)::int as failures from public.login_attempts where email = $1 and attempted_at > now() - interval '10 minutes'`,
      [email],
    )
    if (failures >= MAX_FAILURES) return fail('Too many tries. Wait 10 minutes and try again.')

    // A login that is not a shop member would only ever see empty screens.
    const [user] = await db.query<{ id: string; password_hash: string; is_member: boolean }>(
      `select u.id, u.password_hash,
              exists (select 1 from public.shop_members m where m.user_id = u.id and m.role = 'owner') as is_member
         from public.app_users u where u.email = $1`,
      [email],
    )
    const passwordOk = await verifyPassword(password, user?.password_hash ?? UNKNOWN_USER_HASH)
    if (!user || !passwordOk) {
      await db.query(`delete from public.login_attempts where attempted_at < now() - interval '1 day'`)
      await db.query('insert into public.login_attempts (email) values ($1)', [email])
      return fail('Wrong email or password')
    }
    if (!user.is_member) return fail('This login is not set up for the shop. Ask Infinitix to add it.')

    await db.query('delete from public.login_attempts where email = $1', [email])
    userId = user.id
  } catch (error) {
    console.error('Login failed:', error instanceof Error ? error.message : error)
    return fail('Could not log in. Check internet and try again.')
  }

  ;(await cookies()).set(SESSION_COOKIE, await signSession(userId), sessionCookieOptions)
  // Replace, so Back from the first page does not land on the login form again.
  redirect(safeNext(form.get('next')), RedirectType.replace)
}

export async function signOut(): Promise<void> {
  ;(await cookies()).delete(SESSION_COOKIE)
  redirect('/login', RedirectType.replace)
}
