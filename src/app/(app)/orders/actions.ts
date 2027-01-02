'use server'

import { refresh, revalidatePath } from 'next/cache'
import { z } from 'zod'
import { fail, fieldErrorsByPath, ok, type ActionFailure, type ActionResult } from '@/lib/action-result'
import { todayIso } from '@/lib/dates'
import {
  ORDER_MESSAGES,
  orderEditSchema,
  orderInputSchema,
  PAYMENT_MESSAGES,
  paymentInputSchema,
  type OrderEditInput,
  type OrderInput,
  type OrderItemInput,
  type OrderSheetInput,
  type PaymentInput,
} from '@/lib/order-schema'
import { ORDER_STATUSES, type OrderStatus } from '@/lib/order-status'
import { getDb, getUserId } from '@/server/db'

const uuid = z.guid()
const statusSchema = z.enum(ORDER_STATUSES)

/** Database errors that point at a field of the form. */
const FIELD_ERRORS = new Map<string, Record<string, string>>([
  ['no_items', { items: ORDER_MESSAGES.noItems }],
  ['bad_qty', { items: ORDER_MESSAGES.qty }],
  ['bad_rate', { items: ORDER_MESSAGES.rate }],
  ['item_name_required', { items: ORDER_MESSAGES.itemName }],
  ['dates_required', { deliveryDate: ORDER_MESSAGES.deliveryDate }],
  ['delivery_before_booking', { deliveryDate: ORDER_MESSAGES.deliveryBeforeBooking }],
  ['bad_adjustment', { adjustmentPaise: ORDER_MESSAGES.discountTooBig }],
  ['bad_amount', { advancePaise: ORDER_MESSAGES.amount }],
  ['bad_total', { fixedTotalPaise: ORDER_MESSAGES.amount }],
  ['tailor_name_long', { tailorName: ORDER_MESSAGES.tailorName }],
])

/** Database errors passed to the form as they are (it has a message for each). */
const REPORTED = new Set(['order_locked', 'order_not_found', 'person_not_in_account', 'unknown_garment', 'unknown_field', 'item_not_in_order', 'unknown_tailor'])

function orderFailure(rpc: string, error: { message: string; details?: string | null }): ActionFailure {
  if (error.message === 'bad_value' && error.details) {
    return fail('check_fields', { [`values.${error.details}`]: ORDER_MESSAGES.badValue })
  }
  const fields = FIELD_ERRORS.get(error.message)
  if (fields) return fail('check_fields', fields)
  if (REPORTED.has(error.message)) return fail(error.message)
  console.error(`${rpc} failed:`, error.message)
  return fail('failed')
}

/** Items in the shape create_order and update_order read. */
function rpcItems(items: OrderItemInput[]) {
  return items.map((item) => ({
    ...(item.id ? { id: item.id } : {}),
    person_id: item.personId,
    garment_type_id: item.garmentTypeId,
    item_name: item.itemName,
    qty: item.qty,
    rate_paise: item.ratePaise,
    values: item.values,
    notes: item.notes,
  }))
}

/** The sheet in the shape create_order and update_order read; null when the order has none. */
function rpcSheet(sheet: OrderSheetInput | undefined) {
  return (
    sheet?.map((person) => ({
      person_id: person.personId,
      garments: person.garments.map((garment) => ({
        garment_type_id: garment.garmentTypeId,
        values: garment.values,
        changed: garment.changed,
      })),
    })) ?? null
  )
}

/**
 * Books a new order: slip number, items with their measurements, and the advance, in one
 * transaction. Saving the same order again (a double tap, a retry after a timeout) returns
 * the order already made, because the form sends the same clientRef.
 */
export async function createOrderAction(input: OrderInput): Promise<ActionResult<{ orderId: string; slipNo: number }>> {
  const parsed = orderInputSchema.safeParse(input)
  if (!parsed.success) return fail('check_fields', fieldErrorsByPath(parsed.error.issues))
  const order = parsed.data

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { data, error } = await db.rpc<{ order_id: string; slip_no: number }[]>('create_order', {
    p_client_ref: order.clientRef,
    p_account_id: order.accountId,
    p_booking_date: order.bookingDate,
    p_delivery_date: order.deliveryDate,
    p_adjustment_paise: order.adjustmentPaise,
    p_notes: order.notes,
    p_items: rpcItems(order.items),
    p_advance_paise: order.advancePaise,
    p_advance_method: order.advanceMethod,
    p_fixed_total_paise: order.fixedTotalPaise,
    p_tailor_id: order.tailorId,
    p_tailor_name: order.tailorName,
    p_sheet: rpcSheet(order.sheet),
  })
  if (error) return orderFailure('create_order', error)
  const row = data[0]
  if (!row) return fail('failed')

  refresh()
  return ok({ orderId: row.order_id, slipNo: row.slip_no })
}

/** Saves changes to an open order. Delivered and cancelled orders are locked. */
export async function updateOrderAction(orderId: string, input: OrderEditInput): Promise<ActionResult<null>> {
  if (!uuid.safeParse(orderId).success) return fail('order_not_found')
  const parsed = orderEditSchema.safeParse(input)
  if (!parsed.success) return fail('check_fields', fieldErrorsByPath(parsed.error.issues))
  const changes = parsed.data

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('update_order', {
    p_order_id: orderId,
    p_booking_date: changes.bookingDate,
    p_delivery_date: changes.deliveryDate,
    p_adjustment_paise: changes.adjustmentPaise,
    p_notes: changes.notes,
    p_items: rpcItems(changes.items),
    p_fixed_total_paise: changes.fixedTotalPaise,
    p_tailor_id: changes.tailorId,
    p_tailor_name: changes.tailorName,
    p_sheet: rpcSheet(changes.sheet),
  })
  if (error) return orderFailure('update_order', error)

  refresh()
  return ok(null)
}

/**
 * Errors that mean the order page is out of date, because the order changed on another phone.
 * The page is reloaded with the failure, so it shows what changed.
 */
const STALE = new Set(['order_not_found', 'order_locked', 'bad_status_change', 'item_not_found', 'order_cancelled', 'payment_not_found'])

function orderPageFailure(rpc: string, error: { message: string }): ActionFailure {
  if (STALE.has(error.message)) {
    refresh()
    return fail(error.message)
  }
  console.error(`${rpc} failed:`, error.message)
  return fail('failed')
}

/**
 * Moves an order along Booked → Ready → Delivered, one step back, or to Cancelled.
 * Delivering marks every piece delivered; undoing a delivery clears them.
 */
export async function setStatusAction(orderId: string, status: OrderStatus): Promise<ActionResult<null>> {
  if (!uuid.safeParse(orderId).success) return fail('order_not_found')
  const parsed = statusSchema.safeParse(status)
  if (!parsed.success) return fail('bad_status_change')

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('set_order_status', { p_order_id: orderId, p_status: parsed.data })
  if (error) return orderPageFailure('set_order_status', error)

  refresh()
  return ok(null)
}

/**
 * Deletes an order for good, whatever its status: its items and payments go with it, the
 * customer's saved measurements stay. Every page that lists orders is refreshed, because the
 * order is on several of them (Home, Orders, the customer's page).
 */
export async function deleteOrderAction(orderId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(orderId).success) return fail('order_not_found')

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('delete_order', { p_order_id: orderId })
  if (error) return orderPageFailure('delete_order', error)

  revalidatePath('/', 'layout')
  return ok(null)
}

/** One piece handed over, or not after all. Delivering the last piece delivers the order. */
export async function markItemDeliveredAction(itemId: string, delivered: boolean): Promise<ActionResult<null>> {
  if (!uuid.safeParse(itemId).success) return fail('item_not_found')
  if (typeof delivered !== 'boolean') return fail('failed')

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('mark_item_delivered', { p_item_id: itemId, p_delivered: delivered })
  if (error) return orderPageFailure('mark_item_delivered', error)

  refresh()
  return ok(null)
}

/** A payment after booking. More than what is due is allowed: the order then shows "Refund due". */
export async function addPaymentAction(orderId: string, input: PaymentInput): Promise<ActionResult<null>> {
  if (!uuid.safeParse(orderId).success) return fail('order_not_found')
  const parsed = paymentInputSchema(todayIso()).safeParse(input)
  if (!parsed.success) return fail('check_fields', fieldErrorsByPath(parsed.error.issues))
  const payment = parsed.data

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('add_payment', {
    p_order_id: orderId,
    p_amount_paise: payment.amountPaise,
    p_method: payment.method,
    p_paid_on: payment.paidOn,
    p_note: payment.note,
  })
  if (error?.message === 'bad_amount') return fail('check_fields', { amountPaise: PAYMENT_MESSAGES.amount })
  if (error) return orderPageFailure('add_payment', error)

  refresh()
  return ok(null)
}

/** Deletes a payment. The database keeps a copy, with who deleted it and when. */
export async function deletePaymentAction(paymentId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(paymentId).success) return fail('payment_not_found')

  const db = await getDb()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('delete_payment', { p_payment_id: paymentId, p_deleted_by: db.userId })
  if (error) return orderPageFailure('delete_payment', error)

  refresh()
  return ok(null)
}
