import { z } from 'zod'
import { LOGGED_OUT_MESSAGE, NOT_SAVED_MESSAGE } from './action-result'
import { measurementValuesSchema } from './measurement-schema'

export const PAYMENT_METHODS = ['cash', 'upi', 'other'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', upi: 'UPI', other: 'Other' }

/** The most a money field takes: ₹99,99,999.99. */
export const MAX_AMOUNT_PAISE = 999_999_999
/** The most one order may come to (₹1 crore), well inside the database's totals. */
export const MAX_ORDER_PAISE = 1_000_000_000
export const MAX_QTY = 99
/** Letters in the note on one item (a garment or an "Other" line). */
export const MAX_ITEM_NOTE = 200
/** Letters in a tailor's name, in the shop's list and as a one-off name typed on an order. */
export const MAX_TAILOR_NAME = 40

/** How the shop prices an order: each item has a rate, or the whole order has one amount. */
export const PRICING_MODES = ['item', 'total'] as const
export type PricingMode = (typeof PRICING_MODES)[number]

/** How an order is typed: items, then each garment's measurements, then payment; or one measurement sheet, then quantity and payment. */
export const ORDER_FLOWS = ['detailed', 'simple'] as const
export type OrderFlow = (typeof ORDER_FLOWS)[number]

export const MAX_ITEMS = 50

/** What the order form says next to a field. The order actions turn database errors into these too. */
export const ORDER_MESSAGES = {
  noItems: 'Add at least one garment',
  tooManyItems: `An order can have up to ${MAX_ITEMS} items`,
  qty: 'Quantity must be at least 1',
  qtyMax: `Quantity can be up to ${MAX_QTY}`,
  rate: 'Enter the rate',
  itemName: 'Name the item, e.g. Alteration',
  itemNameLong: 'Keep the name under 80 letters',
  bookingDate: 'Choose the booking date',
  deliveryDate: 'Choose the delivery date',
  deliveryBeforeBooking: "Delivery date can't be before booking date",
  discountTooBig: "The discount can't be more than the items total",
  tooLarge: 'This total is too large. Check the rates.',
  amount: 'Enter the amount in rupees',
  notes: 'Keep notes under 500 letters',
  tailorName: `Keep the tailor name under ${MAX_TAILOR_NAME} letters`,
  badValue: 'This value cannot be saved. Check it.',
} as const

export type OrderTotals = { itemsPaise: number; totalPaise: number; balancePaise: number }

/**
 * The running total shown while typing. After saving, the database's order_totals is the truth.
 * An order with a fixed total owes that, whatever its items and adjustment add up to.
 */
export function computeTotals(
  items: readonly { qty: number; ratePaise: number }[],
  adjustmentPaise: number,
  paidPaise: number,
  fixedTotalPaise: number | null = null,
): OrderTotals {
  const itemsPaise = items.reduce((sum, item) => sum + item.qty * item.ratePaise, 0)
  const totalPaise = fixedTotalPaise ?? itemsPaise + adjustmentPaise
  return { itemsPaise, totalPaise, balancePaise: totalPaise - paidPaise }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const orderItemSchema = z
  .object({
    /** Set for an item already saved on the order (editing). */
    id: z.guid().optional(),
    personId: z.guid(),
    /** null for an "Other" line, such as an alteration or fabric. */
    garmentTypeId: z.guid().nullable(),
    itemName: z.string().trim().max(80, ORDER_MESSAGES.itemNameLong).nullable(),
    qty: z.number().int().min(1, ORDER_MESSAGES.qty).max(MAX_QTY, ORDER_MESSAGES.qtyMax),
    ratePaise: z.number({ error: ORDER_MESSAGES.rate }).int().min(0, ORDER_MESSAGES.rate).max(MAX_AMOUNT_PAISE, ORDER_MESSAGES.tooLarge),
    /** The measurements for this piece, or null when none were taken. */
    values: measurementValuesSchema.nullable(),
    notes: z.string().trim().max(MAX_ITEM_NOTE),
  })
  .superRefine((item, ctx) => {
    if (item.garmentTypeId === null && !item.itemName) {
      ctx.addIssue({ code: 'custom', message: ORDER_MESSAGES.itemName, path: ['itemName'] })
    }
  })

/** Every measurement of everyone on a Simple order, garments that are not ordered included. */
export const orderSheetSchema = z.array(
  z.object({
    personId: z.guid(),
    garments: z.array(
      z.object({
        garmentTypeId: z.guid(),
        values: measurementValuesSchema,
        /** Typed on this order. Only these become the person's new current measurements. */
        changed: z.boolean(),
      }),
    ),
  }),
)
export type OrderSheetInput = z.infer<typeof orderSheetSchema>

const orderFields = {
  accountId: z.guid(),
  bookingDate: z.iso.date({ error: ORDER_MESSAGES.bookingDate }),
  deliveryDate: z.iso.date({ error: ORDER_MESSAGES.deliveryDate }),
  /** Negative for a discount, positive for an extra charge. */
  adjustmentPaise: z.number().int().min(-MAX_AMOUNT_PAISE).max(MAX_AMOUNT_PAISE),
  /** What the whole order costs, in a shop that prices one total per order; null when each item has its rate. */
  fixedTotalPaise: z
    .number({ error: ORDER_MESSAGES.amount })
    .int(ORDER_MESSAGES.amount)
    .min(0, ORDER_MESSAGES.amount)
    .max(MAX_ORDER_PAISE, ORDER_MESSAGES.tooLarge)
    .nullable()
    .default(null),
  /** A tailor from the shop's list; null when the order has none, or a one-off name instead. */
  tailorId: z.guid().nullable().default(null),
  /** A one-off tailor name typed on the order (it is not added to the list); null when a listed tailor was picked or none. */
  tailorName: z.string().trim().max(MAX_TAILOR_NAME, ORDER_MESSAGES.tailorName).nullable().default(null),
  notes: z.string().trim().max(500, ORDER_MESSAGES.notes),
  items: z.array(orderItemSchema).min(1, ORDER_MESSAGES.noItems).max(MAX_ITEMS, ORDER_MESSAGES.tooManyItems),
  /** Only on a Simple order. Left out, a new order is a Detailed one and an edit keeps the sheet it has. */
  sheet: orderSheetSchema.optional(),
}

type CheckedOrder = {
  bookingDate: string
  deliveryDate: string
  adjustmentPaise: number
  fixedTotalPaise: number | null
  items: { qty: number; ratePaise: number }[]
}

function checkOrder<T extends CheckedOrder>(order: T, ctx: z.core.$RefinementCtx<T>) {
  if (ISO_DATE.test(order.bookingDate) && ISO_DATE.test(order.deliveryDate) && order.deliveryDate < order.bookingDate) {
    ctx.addIssue({ code: 'custom', message: ORDER_MESSAGES.deliveryBeforeBooking, path: ['deliveryDate'] })
  }
  if (order.fixedTotalPaise !== null) return // the amount is checked on its own; items and discount are not used
  const { itemsPaise, totalPaise } = computeTotals(order.items, order.adjustmentPaise, 0)
  if (totalPaise < 0) {
    ctx.addIssue({ code: 'custom', message: ORDER_MESSAGES.discountTooBig, path: ['adjustmentPaise'] })
  } else if (Math.max(itemsPaise, totalPaise) > MAX_ORDER_PAISE) {
    ctx.addIssue({ code: 'custom', message: ORDER_MESSAGES.tooLarge, path: ['items'] })
  }
}

/** A new order as the form sends it. `clientRef` makes a repeated save return the order already made. */
export const orderInputSchema = z
  .object({
    clientRef: z.guid(),
    ...orderFields,
    advancePaise: z.number().int().min(0, ORDER_MESSAGES.amount).max(MAX_AMOUNT_PAISE, ORDER_MESSAGES.amount),
    advanceMethod: z.enum(PAYMENT_METHODS),
  })
  .superRefine(checkOrder)

/** Changes to an open order (payments are added on the order page, not here). */
export const orderEditSchema = z.object(orderFields).superRefine(checkOrder)

export type OrderItemInput = z.infer<typeof orderItemSchema>
export type OrderInput = z.infer<typeof orderInputSchema>
export type OrderEditInput = z.infer<typeof orderEditSchema>

/** What the Add payment sheet says next to a field. */
export const PAYMENT_MESSAGES = {
  amount: 'Enter the amount paid',
  tooLarge: 'This amount is too large. Check it.',
  date: 'Choose the date it was paid',
  futureDate: "The date can't be in the future",
  note: 'Keep the note under 200 letters',
} as const

/** A payment taken on the order page. `today` is the shop's date: a payment can't be dated after it. */
export function paymentInputSchema(today: string) {
  return z.object({
    amountPaise: z
      .number({ error: PAYMENT_MESSAGES.amount })
      .int(PAYMENT_MESSAGES.amount)
      .min(1, PAYMENT_MESSAGES.amount)
      .max(MAX_AMOUNT_PAISE, PAYMENT_MESSAGES.tooLarge),
    method: z.enum(PAYMENT_METHODS),
    paidOn: z.iso.date({ error: PAYMENT_MESSAGES.date }).refine((date) => date <= today, PAYMENT_MESSAGES.futureDate),
    note: z.string().trim().max(200, PAYMENT_MESSAGES.note),
  })
}

export type PaymentInput = z.infer<ReturnType<typeof paymentInputSchema>>

/**
 * Why a save failed, as the order actions report it (ActionFailure.error), and what the screen says.
 * Anything else, a dropped connection included, is the plain "Not saved" message.
 */
const SAVE_ERROR_MESSAGES = new Map<string, string>([
  ['logged_out', LOGGED_OUT_MESSAGE],
  ['check_fields', 'Not saved. Check the highlighted fields.'],
  ['order_locked', "This order is delivered or cancelled, so it can't be changed."],
  ['order_not_found', 'This order could not be found. Go back and open it again.'],
  ['person_not_in_account', 'Someone on this order moved to another mobile number. Remove their items, then save.'],
  ['unknown_garment', 'A garment on this order is no longer in use. Remove it, then save.'],
  ['unknown_field', 'Measurement fields changed in Settings. Reload the page, check the measurements, then save.'],
  ['item_not_in_order', 'This order was changed on another phone. Reload the page, then edit again.'],
  ['unknown_tailor', 'This tailor was removed in Settings. Choose another tailor, then save.'],
  // The order page reloads itself after these, so it already shows what changed.
  ['bad_status_change', 'This order was changed on another phone. Check it and try again.'],
  ['item_not_found', 'This piece is no longer on the order.'],
  ['order_cancelled', "This order is cancelled, so payments can't be added."],
  ['payment_not_found', 'This payment was already deleted.'],
])

export function saveErrorMessage(code: string): string {
  return SAVE_ERROR_MESSAGES.get(code) ?? NOT_SAVED_MESSAGE
}
