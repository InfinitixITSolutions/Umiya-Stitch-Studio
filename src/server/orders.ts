import 'server-only'
import { parseSnapshot, type Snapshot } from '@/lib/measurement-values'
import type { PaymentMethod } from '@/lib/order-schema'
import type { OrderStatus } from '@/lib/order-status'
import { isUuid } from '@/server/customers'
import type { DB } from '@/server/supabase'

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
  const { data, error } = await db
    .from('due_orders')
    .select('order_id, slip_no, account_id, mobile, names, delivery_date, status, balance_paise')
    .order('delivery_date')
    .order('slip_no')
  if (error) throw new Error(`Could not load due orders: ${error.message}`)

  return data.map((row) => ({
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
  const [orderResult, totalsResult] = await Promise.all([
    db
      .from('orders')
      .select(
        'id, slip_no, status, account_id, booking_date, delivery_date, adjustment_paise, notes, updated_at, accounts(mobile), order_items(id, person_id, garment_type_id, item_name, qty, rate_paise, measurements, notes, delivered_at, sort_order, people(name)), payments(id, amount_paise, method, paid_on, note, created_at)',
      )
      .eq('id', orderId)
      .maybeSingle(),
    db.from('order_totals').select('items_paise, total_paise, paid_paise, balance_paise').eq('order_id', orderId).maybeSingle(),
  ])
  if (orderResult.error) throw new Error(`Could not load order: ${orderResult.error.message}`)
  if (totalsResult.error) throw new Error(`Could not load order totals: ${totalsResult.error.message}`)
  const row = orderResult.data
  if (!row) return null
  const totals = totalsResult.data

  return {
    orderId: row.id,
    slipNo: row.slip_no,
    status: row.status,
    accountId: row.account_id,
    mobile: row.accounts?.mobile ?? '',
    bookingDate: row.booking_date,
    deliveryDate: row.delivery_date,
    adjustmentPaise: row.adjustment_paise,
    notes: row.notes,
    updatedAt: row.updated_at,
    itemsPaise: totals?.items_paise ?? 0,
    totalPaise: totals?.total_paise ?? 0,
    paidPaise: totals?.paid_paise ?? 0,
    balancePaise: totals?.balance_paise ?? 0,
    items: [...row.order_items]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item) => ({
        id: item.id,
        personId: item.person_id,
        personName: item.people?.name ?? '',
        garmentTypeId: item.garment_type_id,
        name: item.item_name,
        qty: item.qty,
        ratePaise: item.rate_paise,
        notes: item.notes,
        deliveredAt: item.delivered_at,
        snapshot: parseSnapshot(item.measurements),
      })),
    payments: [...row.payments]
      .sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at))
      .map((payment) => ({
        id: payment.id,
        amountPaise: payment.amount_paise,
        method: payment.method,
        paidOn: payment.paid_on,
        note: payment.note,
      })),
  }
}
