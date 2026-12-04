'use server'

import { redirect, RedirectType } from 'next/navigation'
import { z } from 'zod'
import { fail, type ActionResult } from '@/lib/action-result'
import { createClient } from '@/server/supabase'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter the email address you log in with.'),
  password: z.string().min(1, 'Enter your password.'),
})

/** Only same-site paths, so a crafted link cannot send the owner to another website after logging in. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === 'string' ? value : ''
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/'
}

export async function signIn(_prev: ActionResult<null> | null, form: FormData): Promise<ActionResult<null>> {
  const parsed = loginSchema.safeParse({ email: form.get('email'), password: form.get('password') })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message
    return fail('Check the highlighted fields.', fieldErrors)
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) {
    if (error.code === 'invalid_credentials' || error.status === 400) return fail('Wrong email or password')
    if (error.status === 429) return fail('Too many tries. Wait a minute and try again.')
    return fail('Could not log in. Check internet and try again.')
  }

  // A login that is not a shop member would only ever see empty screens.
  const { data: isMember } = await supabase.rpc('is_shop_member')
  if (!isMember) {
    await supabase.auth.signOut()
    return fail('This login is not set up for the shop. Ask Infinitix to add it.')
  }

  // Replace, so Back from the first page does not land on the login form again.
  redirect(safeNext(form.get('next')), RedirectType.replace)
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login', RedirectType.replace)
}
