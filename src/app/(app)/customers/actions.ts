'use server'

import { refresh } from 'next/cache'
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

const uuid = z.guid()
const nameSchema = z.string().trim().min(1, 'Enter the name.').max(80, 'Keep the name under 80 letters.')

/** Another family member on this mobile number. */
export async function addPersonAction(accountId: string, name: string): Promise<ActionResult<{ personId: string }>> {
  const parsedName = nameSchema.safeParse(name)
  if (!uuid.safeParse(accountId).success) return fail(NOT_SAVED_MESSAGE)
  if (!parsedName.success) return fail('Check the name.', { name: parsedName.error.issues[0].message })

  const db = await createClient()
  if (!(await getUserId(db))) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.rpc('add_person', { p_account_id: accountId, p_name: parsedName.data })
  const row = data?.[0]
  if (error || !row) {
    if (error?.message === 'name_required') return fail('Check the name.', { name: 'Enter the name.' })
    console.error('add_person failed:', error?.message)
    return fail(NOT_SAVED_MESSAGE)
  }
  refresh()
  return ok({ personId: row.person_id })
}

const storedValue = z.union([
  z.object({ v: z.number().gt(0).lt(200), loose: z.boolean() }).strict(),
  z.object({ t: z.string().trim().min(1).max(200) }).strict(),
  z.object({ c: z.string().trim().min(1).max(80) }).strict(),
])
const valuesSchema = z.record(z.guid(), storedValue)

/** Saves a new measurement set for one garment (earlier sets stay in the history). */
export async function saveMeasurementsAction(
  personId: string,
  garmentId: string,
  values: Record<string, unknown>,
): Promise<ActionResult<{ setId: string }>> {
  const parsed = valuesSchema.safeParse(values)
  if (!uuid.safeParse(personId).success || !uuid.safeParse(garmentId).success || !parsed.success) {
    return fail('Some values could not be read. Check them and save again.')
  }
  if (Object.keys(parsed.data).length === 0) return fail('Enter at least one measurement.')

  const db = await createClient()
  if (!(await getUserId(db))) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.rpc('save_measurements', {
    p_person_id: personId,
    p_garment_type_id: garmentId,
    p_values: parsed.data,
  })
  if (error) {
    if (error.message === 'bad_value' && error.details) {
      return fail('Check the highlighted fields.', { [error.details]: 'This value cannot be saved. Check it.' })
    }
    if (error.message === 'unknown_field') return fail('The fields for this garment changed. Go back and open it again.')
    if (error.message === 'no_values') return fail('Enter at least one measurement.')
    console.error('save_measurements failed:', error.message)
    return fail(NOT_SAVED_MESSAGE)
  }
  refresh()
  return ok({ setId: data })
}

/** Moves a family member to another mobile number (made into a new customer number when new). */
export async function movePersonAction(personId: string, mobile: string): Promise<ActionResult<{ accountId: string }>> {
  const target = normalizeMobile(mobile)
  if (!uuid.safeParse(personId).success) return fail(NOT_SAVED_MESSAGE)
  if (!target) return fail('Check the number.', { mobile: MOBILE_MESSAGE })

  const db = await createClient()
  if (!(await getUserId(db))) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.rpc('move_person', { p_person_id: personId, p_target_mobile: target })
  if (error) {
    if (error.message === 'bad_mobile') return fail('Check the number.', { mobile: MOBILE_MESSAGE })
    console.error('move_person failed:', error.message)
    return fail(NOT_SAVED_MESSAGE)
  }
  refresh()
  return ok({ accountId: data })
}

/** Hides a family member from search and the family list; their orders and measurements stay. */
export async function archivePersonAction(personId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(personId).success) return fail(NOT_SAVED_MESSAGE)

  const db = await createClient()
  if (!(await getUserId(db))) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db
    .from('people')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', personId)
    .is('archived_at', null)
    .select('id')
  if (error || data.length === 0) {
    if (error) console.error('archive person failed:', error.message)
    return fail(NOT_SAVED_MESSAGE)
  }
  refresh()
  return ok(null)
}
