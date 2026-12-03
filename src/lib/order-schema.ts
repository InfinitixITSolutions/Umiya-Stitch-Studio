import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')

export const orderItemSchema = z
  .object({
    id: z.string().optional(),
    personId: z.string().min(1, 'Pick who this is for'),
    garmentTypeId: z.string().nullable(),
    itemName: z.string().nullable(),
    qty: z.number().int().min(1, 'Quantity must be at least 1'),
    ratePaise: z.number().int().min(0, "Rate can't be negative"),
    values: z.record(z.string(), z.unknown()).nullable(),
    notes: z.string(),
  })
  .refine((i) => i.garmentTypeId !== null || (i.itemName ?? '').trim() !== '', {
    message: 'Name the item, e.g. Alteration',
    path: ['itemName'],
  })

export const orderInputSchema = z
  .object({
    clientRef: z.uuid(),
    accountId: z.string().min(1),
    bookingDate: isoDate,
    deliveryDate: isoDate,
    adjustmentPaise: z.number().int(),
    notes: z.string(),
    items: z.array(orderItemSchema).min(1, 'Add at least one garment'),
    advancePaise: z.number().int().min(0, "Advance can't be negative"),
    advanceMethod: z.enum(['cash', 'upi', 'other']),
  })
  .refine((o) => o.deliveryDate >= o.bookingDate, {
    message: "Delivery date can't be before booking date",
    path: ['deliveryDate'],
  })

export type OrderItemInput = z.infer<typeof orderItemSchema>
export type OrderInput = z.infer<typeof orderInputSchema>
export type PaymentMethod = OrderInput['advanceMethod']

/** Live total shown while typing. After saving, the database total is the truth. */
export function computeTotals(
  items: Pick<OrderItemInput, 'qty' | 'ratePaise'>[],
  adjustmentPaise: number,
  paidPaise: number,
): { itemsPaise: number; totalPaise: number; balancePaise: number } {
  const itemsPaise = items.reduce((sum, i) => sum + i.qty * i.ratePaise, 0)
  const totalPaise = itemsPaise + adjustmentPaise
  return { itemsPaise, totalPaise, balancePaise: totalPaise - paidPaise }
}
