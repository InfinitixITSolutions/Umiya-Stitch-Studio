import 'server-only'
import type { DB } from '@/server/supabase'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export type CreateCustomerOutcome =
  | { ok: true; accountId: string; personId: string; customerNo: number }
  | { ok: false; reason: 'mobile_exists'; accountId: string; holderName: string | null }
  | { ok: false; reason: 'bad_mobile' | 'bad_alt_mobile' | 'name_required' | 'failed' }

/** Adds a customer: a new mobile number (account) with its first person. */
export async function createCustomer(
  db: DB,
  input: { mobile: string; name: string; altMobile: string | null },
): Promise<CreateCustomerOutcome> {
  const { data, error } = await db.rpc('create_customer', {
    p_mobile: input.mobile,
    p_name: input.name,
    ...(input.altMobile ? { p_alt_mobile: input.altMobile } : {}),
  })

  if (error) {
    if (error.message === 'mobile_exists' && isUuid(error.details)) {
      return { ok: false, reason: 'mobile_exists', accountId: error.details, holderName: await accountHolderName(db, error.details) }
    }
    if (error.message === 'bad_mobile' || error.message === 'bad_alt_mobile' || error.message === 'name_required') {
      return { ok: false, reason: error.message }
    }
    console.error('create_customer failed:', error.message)
    return { ok: false, reason: 'failed' }
  }

  const row = data[0]
  if (!row) return { ok: false, reason: 'failed' }
  return { ok: true, accountId: row.account_id, personId: row.person_id, customerNo: row.customer_no }
}

/** The first family member on an account (lowest customer number), to say whose number it is. */
export async function accountHolderName(db: DB, accountId: string): Promise<string | null> {
  const { data } = await db
    .from('people')
    .select('name')
    .eq('account_id', accountId)
    .is('archived_at', null)
    .order('customer_no')
    .limit(1)
    .maybeSingle()
  return data?.name ?? null
}

export type CustomerPerson = { id: string; name: string; customerNo: number }
export type Customer = { accountId: string; mobile: string; altMobile: string | null; people: CustomerPerson[] }

/** An account with its family members (archived ones left out), or null when there is no such account. */
export async function getCustomer(db: DB, accountId: string): Promise<Customer | null> {
  if (!isUuid(accountId)) return null
  const { data, error } = await db
    .from('accounts')
    .select('id, mobile, alt_mobile, people(id, name, customer_no, archived_at)')
    .eq('id', accountId)
    .maybeSingle()
  if (error) throw new Error(`Could not load customer: ${error.message}`)
  if (!data) return null

  return {
    accountId: data.id,
    mobile: data.mobile,
    altMobile: data.alt_mobile,
    people: data.people
      .filter((person) => person.archived_at === null)
      .sort((a, b) => a.customer_no - b.customer_no)
      .map((person) => ({ id: person.id, name: person.name, customerNo: person.customer_no })),
  }
}
