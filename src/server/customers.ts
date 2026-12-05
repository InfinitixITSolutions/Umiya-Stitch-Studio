import 'server-only'
import type { StoredValues } from '@/lib/measurement-values'
import { groupKey } from '@/lib/order-draft'
import type { OrderStatus } from '@/lib/order-status'
import type { DB } from '@/server/db'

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
  const { data, error } = await db.rpc<{ account_id: string; person_id: string; customer_no: number }[]>('create_customer', {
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
  const { data } = await db.attempt<{ name: string }>(
    'select name from public.people where account_id = $1 and archived_at is null order by customer_no limit 1',
    [accountId],
  )
  return data?.[0]?.name ?? null
}

export type CustomerPerson = { id: string; name: string; customerNo: number }
export type Customer = { accountId: string; mobile: string; altMobile: string | null; people: CustomerPerson[] }

/** An account with its family members (archived ones left out), or null when there is no such account. */
export async function getCustomer(db: DB, accountId: string): Promise<Customer | null> {
  if (!isUuid(accountId)) return null
  const [accounts, people] = await Promise.all([
    db.query<{ id: string; mobile: string; alt_mobile: string | null }>(
      'select id, mobile, alt_mobile from public.accounts where id = $1',
      [accountId],
    ),
    db.query<{ id: string; name: string; customer_no: number }>(
      'select id, name, customer_no from public.people where account_id = $1 and archived_at is null order by customer_no',
      [accountId],
    ),
  ])
  const account = accounts[0]
  if (!account) return null

  return {
    accountId: account.id,
    mobile: account.mobile,
    altMobile: account.alt_mobile,
    people: people.map((person) => ({ id: person.id, name: person.name, customerNo: person.customer_no })),
  }
}

/** A family member on this account (archived ones count as missing). */
export async function getPerson(db: DB, accountId: string, personId: string): Promise<CustomerPerson | null> {
  if (!isUuid(accountId) || !isUuid(personId)) return null
  const [row] = await db.query<{ id: string; name: string; customer_no: number }>(
    'select id, name, customer_no from public.people where id = $1 and account_id = $2 and archived_at is null',
    [personId, accountId],
  )
  return row ? { id: row.id, name: row.name, customerNo: row.customer_no } : null
}

export type MeasurementSet = { id: string; garmentId: string; values: StoredValues; takenAt: string; orderId: string | null }

const asValues = (json: unknown): StoredValues =>
  typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as StoredValues) : {}

/** The newest set of each garment for one person, by garment id. */
export async function getCurrentMeasurements(db: DB, personId: string): Promise<Map<string, MeasurementSet>> {
  const rows = await db.query<{ measurement_set_id: string; garment_type_id: string; values: unknown; taken_at: string }>(
    'select measurement_set_id, garment_type_id, "values", taken_at from public.person_current_measurements where person_id = $1',
    [personId],
  )
  return new Map(
    rows.map((row) => [
      row.garment_type_id,
      { id: row.measurement_set_id, garmentId: row.garment_type_id, values: asValues(row.values), takenAt: row.taken_at, orderId: null },
    ]),
  )
}

/** The current measurements of these people, keyed by groupKey(person, garment): where a new order starts. */
export async function getMeasurementBaselines(db: DB, personIds: string[]): Promise<Record<string, StoredValues>> {
  if (personIds.length === 0) return {}
  const rows = await db.query<{ person_id: string; garment_type_id: string; values: unknown }>(
    'select person_id, garment_type_id, "values" from public.person_current_measurements where person_id = any($1::uuid[])',
    [personIds],
  )
  return Object.fromEntries(rows.map((row) => [groupKey(row.person_id, row.garment_type_id), asValues(row.values)]))
}

/** Every set of one garment for one person, newest first (the first one is current). */
export async function listMeasurementSets(db: DB, personId: string, garmentId: string): Promise<MeasurementSet[]> {
  const rows = await db.query<{ id: string; garment_type_id: string; values: unknown; taken_at: string; order_id: string | null }>(
    `select id, garment_type_id, "values", taken_at, order_id from public.measurement_sets
      where person_id = $1 and garment_type_id = $2
      order by taken_at desc, id desc limit 50`,
    [personId, garmentId],
  )
  return rows.map((row) => ({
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
  const rows = await db.query<{
    order_id: string
    slip_no: number
    booking_date: string
    delivery_date: string
    status: OrderStatus
    total_paise: number | null
    paid_paise: number | null
  }>(
    `select order_id, slip_no, booking_date, delivery_date, status, total_paise, paid_paise
       from public.person_orders where person_id = $1 order by booking_date desc, slip_no desc`,
    [personId],
  )
  return rows.map((row) => ({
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
  const rows = await db.query<{ item_name: string; qty: number }>(
    'select item_name, qty from public.order_items where order_id = $1 and person_id = $2 order by sort_order',
    [orderId, personId],
  )
  return rows.map((row) => ({ name: row.item_name, qty: row.qty }))
}
