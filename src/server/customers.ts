import 'server-only'
import type { StoredValues } from '@/lib/measurement-values'
import { groupKey } from '@/lib/order-draft'
import type { OrderStatus } from '@/lib/order-status'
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

/** A family member on this account (archived ones count as missing). */
export async function getPerson(db: DB, accountId: string, personId: string): Promise<CustomerPerson | null> {
  if (!isUuid(accountId) || !isUuid(personId)) return null
  const { data, error } = await db
    .from('people')
    .select('id, name, customer_no')
    .eq('id', personId)
    .eq('account_id', accountId)
    .is('archived_at', null)
    .maybeSingle()
  if (error) throw new Error(`Could not load person: ${error.message}`)
  return data ? { id: data.id, name: data.name, customerNo: data.customer_no } : null
}

export type MeasurementSet = { id: string; garmentId: string; values: StoredValues; takenAt: string; orderId: string | null }

const asValues = (json: unknown): StoredValues =>
  typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as StoredValues) : {}

/** The newest set of each garment for one person, by garment id. */
export async function getCurrentMeasurements(db: DB, personId: string): Promise<Map<string, MeasurementSet>> {
  const { data, error } = await db
    .from('person_current_measurements')
    .select('measurement_set_id, garment_type_id, values, taken_at')
    .eq('person_id', personId)
  if (error) throw new Error(`Could not load measurements: ${error.message}`)
  return new Map(
    data.map((row) => [
      row.garment_type_id,
      { id: row.measurement_set_id, garmentId: row.garment_type_id, values: asValues(row.values), takenAt: row.taken_at, orderId: null },
    ]),
  )
}

/** The current measurements of these people, keyed by groupKey(person, garment): where a new order starts. */
export async function getMeasurementBaselines(db: DB, personIds: string[]): Promise<Record<string, StoredValues>> {
  if (personIds.length === 0) return {}
  const { data, error } = await db
    .from('person_current_measurements')
    .select('person_id, garment_type_id, values')
    .in('person_id', personIds)
  if (error) throw new Error(`Could not load measurements: ${error.message}`)
  return Object.fromEntries(data.map((row) => [groupKey(row.person_id, row.garment_type_id), asValues(row.values)]))
}

/** Every set of one garment for one person, newest first (the first one is current). */
export async function listMeasurementSets(db: DB, personId: string, garmentId: string): Promise<MeasurementSet[]> {
  const { data, error } = await db
    .from('measurement_sets')
    .select('id, garment_type_id, values, taken_at, order_id')
    .eq('person_id', personId)
    .eq('garment_type_id', garmentId)
    .order('taken_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(50)
  if (error) throw new Error(`Could not load measurement history: ${error.message}`)
  return data.map((row) => ({
    id: row.id,
    garmentId: row.garment_type_id,
    values: asValues(row.values),
    takenAt: row.taken_at,
    orderId: row.order_id,
  }))
}

export type PersonOrder = {
  orderId: string
  slipNo: number
  bookingDate: string
  deliveryDate: string
  status: OrderStatus
  totalPaise: number
  paidPaise: number
}

/** Orders with a piece for this person, newest first. */
export async function listPersonOrders(db: DB, personId: string): Promise<PersonOrder[]> {
  const { data, error } = await db
    .from('person_orders')
    .select('order_id, slip_no, booking_date, delivery_date, status, total_paise, paid_paise')
    .eq('person_id', personId)
    .order('booking_date', { ascending: false })
    .order('slip_no', { ascending: false })
  if (error) throw new Error(`Could not load orders: ${error.message}`)
  return data.map((row) => ({
    orderId: row.order_id,
    slipNo: row.slip_no,
    bookingDate: row.booking_date,
    deliveryDate: row.delivery_date,
    status: row.status,
    totalPaise: row.total_paise ?? 0,
    paidPaise: row.paid_paise ?? 0,
  }))
}

/** This person's pieces on one order: "Shirt" ×2, "Pant". */
export async function listPersonItems(db: DB, orderId: string, personId: string): Promise<{ name: string; qty: number }[]> {
  const { data, error } = await db
    .from('order_items')
    .select('item_name, qty, sort_order')
    .eq('order_id', orderId)
    .eq('person_id', personId)
    .order('sort_order')
  if (error) throw new Error(`Could not load order items: ${error.message}`)
  return data.map((row) => ({ name: row.item_name, qty: row.qty }))
}
