'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { fail, fieldErrorsByPath, ok, type ActionFailure, type ActionResult } from '@/lib/action-result'
import {
  ORDER_MESSAGES,
  orderEditSchema,
  orderInputSchema,
  type OrderEditInput,
  type OrderInput,
  type OrderItemInput,
} from '@/lib/order-schema'
import { createClient, getUserId } from '@/server/supabase'
import type { Json } from '@/types/database'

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
])

/** Database errors passed to the form as they are (it has a message for each). */
const REPORTED = new Set(['order_locked', 'order_not_found', 'person_not_in_account', 'unknown_garment', 'unknown_field', 'item_not_in_order'])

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
function rpcItems(items: OrderItemInput[]): Json {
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

/**
 * Books a new order: slip number, items with their measurements, and the advance, in one
 * transaction. Saving the same order again (a double tap, a retry after a timeout) returns
 * the order already made, because the form sends the same clientRef.
 */
export async function createOrderAction(input: OrderInput): Promise<ActionResult<{ orderId: string; slipNo: number }>> {
  const parsed = orderInputSchema.safeParse(input)
  if (!parsed.success) return fail('check_fields', fieldErrorsByPath(parsed.error.issues))
  const order = parsed.data

  const db = await createClient()
  if (!(await getUserId(db))) return fail('logged_out')

  const { data, error } = await db.rpc('create_order', {
    p_client_ref: order.clientRef,
    p_account_id: order.accountId,
    p_booking_date: order.bookingDate,
    p_delivery_date: order.deliveryDate,
    p_adjustment_paise: order.adjustmentPaise,
    p_notes: order.notes,
    p_items: rpcItems(order.items),
    p_advance_paise: order.advancePaise,
    p_advance_method: order.advanceMethod,
  })
  if (error) return orderFailure('create_order', error)
  const row = data[0]
  if (!row) return fail('failed')

  refresh()
  return ok({ orderId: row.order_id, slipNo: row.slip_no })
}

/** Saves changes to an open order. Delivered and cancelled orders are locked. */
export async function updateOrderAction(orderId: string, input: OrderEditInput): Promise<ActionResult<null>> {
  if (!z.guid().safeParse(orderId).success) return fail('order_not_found')
  const parsed = orderEditSchema.safeParse(input)
  if (!parsed.success) return fail('check_fields', fieldErrorsByPath(parsed.error.issues))
  const changes = parsed.data

  const db = await createClient()
  if (!(await getUserId(db))) return fail('logged_out')

  const { error } = await db.rpc('update_order', {
    p_order_id: orderId,
    p_booking_date: changes.bookingDate,
    p_delivery_date: changes.deliveryDate,
    p_adjustment_paise: changes.adjustmentPaise,
    p_notes: changes.notes,
    p_items: rpcItems(changes.items),
  })
  if (error) return orderFailure('update_order', error)

  refresh()
  return ok(null)
}
