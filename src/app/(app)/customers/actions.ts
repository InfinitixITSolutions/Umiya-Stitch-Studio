'use server'

import { z } from 'zod'
import { fail, fieldErrorsOf, LOGGED_OUT_MESSAGE, NOT_SAVED_MESSAGE, ok, type ActionResult } from '@/lib/action-result'
import { normalizeMobile } from '@/lib/mobile'
import { createCustomer } from '@/server/customers'
import { createClient, getUserId } from '@/server/supabase'

const MOBILE_MESSAGE = 'Enter a 10-digit mobile number.'

const newCustomerSchema = z.object({
  mobile: z
    .string()
    .refine((value) => normalizeMobile(value) !== null, MOBILE_MESSAGE)
    .transform((value) => normalizeMobile(value) as string),
  name: z.string().trim().min(1, 'Enter the name.').max(80, 'Keep the name under 80 letters.'),
  altMobile: z
    .string()
    .trim()
    .refine((value) => value === '' || normalizeMobile(value) !== null, 'Enter a 10-digit mobile number, or leave it empty.')
    .transform((value) => (value === '' ? null : normalizeMobile(value))),
})

export type NewCustomerResult = ActionResult<{ accountId: string; personId: string }>

const text = (form: FormData, key: string) => {
  const value = form.get(key)
  return typeof value === 'string' ? value : ''
}

/**
 * Adds a customer from the "New customer" form.
 * When the mobile number is already a customer, says whose it is and passes that
 * account's id back (meta.accountId) so the form can offer to open it.
 */
export async function createCustomerAction(_prev: NewCustomerResult | null, form: FormData): Promise<NewCustomerResult> {
  const parsed = newCustomerSchema.safeParse({
    mobile: text(form, 'mobile'),
    name: text(form, 'name'),
    altMobile: text(form, 'altMobile'),
  })
  if (!parsed.success) return fail('Check the highlighted fields.', fieldErrorsOf(parsed.error.issues))

  const db = await createClient()
  if (!(await getUserId(db))) return fail(LOGGED_OUT_MESSAGE)

  const outcome = await createCustomer(db, parsed.data)
  if (outcome.ok) return ok({ accountId: outcome.accountId, personId: outcome.personId })

  switch (outcome.reason) {
    case 'mobile_exists':
      return fail(
        'mobile_exists',
        { mobile: `This number already belongs to ${outcome.holderName ?? 'another customer'}.` },
        { accountId: outcome.accountId },
      )
    case 'bad_mobile':
      return fail('Check the highlighted fields.', { mobile: MOBILE_MESSAGE })
    case 'bad_alt_mobile':
      return fail('Check the highlighted fields.', { altMobile: 'Enter a 10-digit mobile number, or leave it empty.' })
    case 'name_required':
      return fail('Check the highlighted fields.', { name: 'Enter the name.' })
    default:
      return fail(NOT_SAVED_MESSAGE)
  }
}
