import 'server-only'
import { parseSnapshot, type Snapshot } from '@/lib/measurement-values'
import type { PaymentMethod } from '@/lib/order-schema'
import type { OrderStatus } from '@/lib/order-status'
import { isUuid } from '@/server/customers'
import type { DB } from '@/server/db'

export type DueOrder = {
  orderId: string
  slipNo: number
  accountId: string
  mobile: string
  names: string[]
  deliveryDate: string
  status: 'booked' | 'ready'
  balancePaise: number
}

/** Orders not yet delivered or cancelled, soonest delivery first. */
export async function listDueOrders(db: DB): Promise<DueOrder[]> {
  const rows = await db.query<{
    order_id: string
    slip_no: number
    account_id: string
    mobile: string
    names: string[] | null
    delivery_date: string
    status: string
    balance_paise: number | null
  }>(
    `select order_id, slip_no, account_id, mobile, names, delivery_date, status, balance_paise
       from public.due_orders order by delivery_date, slip_no`,
  )

  return rows.map((row) => ({
    orderId: row.order_id,
    slipNo: row.slip_no,
    accountId: row.account_id,
    mobile: row.mobile,
    names: row.names ?? [],
    deliveryDate: row.delivery_date,
    status: row.status === 'ready' ? 'ready' : 'booked',
    balancePaise: row.balance_paise ?? 0,
  }))
}

export type OrderItemDetail = {
  id: string
  personId: string
  personName: string
  garmentTypeId: string | null
  /** The garment's name when the order was saved, or what an "Other" line is called. */
  name: string
  qty: number
  ratePaise: number
  notes: string
  deliveredAt: string | null
  /** The measurements frozen on this piece, with the labels they had then. */
  snapshot: Snapshot | null
}

export type OrderPayment = {
  id: string
  amountPaise: number
  method: PaymentMethod
  /** The shop day it was paid, "YYYY-MM-DD". */
  paidOn: string
  /** "Advance" for the payment taken when the order was booked. */
  note: string
}

export type OrderDetail = {
  orderId: string
  slipNo: number
  status: OrderStatus
  accountId: string
  mobile: string
  bookingDate: string
  deliveryDate: string
  adjustmentPaise: number
  /** The one amount the whole order costs; null when each item has its rate. */
  fixedTotalPaise: number | null
  notes: string
  updatedAt: string
  itemsPaise: number
  totalPaise: number
  paidPaise: number
  balancePaise: number
  items: OrderItemDetail[]
  /** Oldest first, the way they were paid. */
  payments: OrderPayment[]
}

/** One order with its items (in slip order), payments and totals, or null when there is no such order. */
export async function getOrder(db: DB, orderId: string): Promise<OrderDetail | null> {
  if (!isUuid(orderId)) return null
  const [orders, items, payments, totals] = await Promise.all([
    db.query<{
      id: string
      slip_no: number
      status: OrderStatus
      account_id: string
      booking_date: string
      delivery_date: string
      adjustment_paise: number
      fixed_total_paise: number | null
      notes: string
      updated_at: string
      mobile: string | null
    }>(
      `select o.id, o.slip_no, o.status, o.account_id, o.booking_date, o.delivery_date, o.adjustment_paise,
              o.fixed_total_paise, o.notes, o.updated_at, a.mobile
         from public.orders o left join public.accounts a on a.id = o.account_id
        where o.id = $1`,
      [orderId],
    ),
    db.query<{
      id: string
      person_id: string
      person_name: string | null
      garment_type_id: string | null
      item_name: string
      qty: number
      rate_paise: number
      measurements: unknown
      notes: string
      delivered_at: string | null
    }>(
      `select i.id, i.person_id, p.name as person_name, i.garment_type_id, i.item_name, i.qty, i.rate_paise,
              i.measurements, i.notes, i.delivered_at
         from public.order_items i left join public.people p on p.id = i.person_id
        where i.order_id = $1 order by i.sort_order, i.created_at`,
      [orderId],
    ),
    db.query<{ id: string; amount_paise: number; method: PaymentMethod; paid_on: string; note: string }>(
      'select id, amount_paise, method, paid_on, note from public.payments where order_id = $1 order by paid_on, created_at',
      [orderId],
    ),
    db.query<{ items_paise: number; total_paise: number; paid_paise: number; balance_paise: number }>(
      'select items_paise, total_paise, paid_paise, balance_paise from public.order_totals where order_id = $1',
      [orderId],
    ),
  ])
  const row = orders[0]
  if (!row) return null
  const sums = totals[0]

  return {
    orderId: row.id,
    slipNo: row.slip_no,
    status: row.status,
    accountId: row.account_id,
    mobile: row.mobile ?? '',
    bookingDate: row.booking_date,
    deliveryDate: row.delivery_date,
    adjustmentPaise: row.adjustment_paise,
    fixedTotalPaise: row.fixed_total_paise,
    notes: row.notes,
    updatedAt: row.updated_at,
    itemsPaise: sums?.items_paise ?? 0,
    totalPaise: sums?.total_paise ?? 0,
    paidPaise: sums?.paid_paise ?? 0,
    balancePaise: sums?.balance_paise ?? 0,
    items: items.map((item) => ({
      id: item.id,
      personId: item.person_id,
      personName: item.person_name ?? '',
      garmentTypeId: item.garment_type_id,
      name: item.item_name,
      qty: item.qty,
      ratePaise: item.rate_paise,
      notes: item.notes,
      deliveredAt: item.delivered_at,
      snapshot: parseSnapshot(item.measurements),
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      amountPaise: payment.amount_paise,
      method: payment.method,
      paidOn: payment.paid_on,
      note: payment.note,
    })),
  }
}
