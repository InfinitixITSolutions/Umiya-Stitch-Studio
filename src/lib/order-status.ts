import type { Database } from '@/types/database'

export type OrderStatus = Database['public']['Enums']['order_status']

export const STATUS_LABEL: Record<OrderStatus, string> = {
  booked: 'Booked',
  ready: 'Ready',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

/** Chip colours: blue while being made, green when ready to collect, grey when done. */
export const STATUS_TONE: Record<OrderStatus, string> = {
  booked: 'bg-sky-100 text-sky-900',
  ready: 'bg-green-100 text-green-800',
  delivered: 'bg-muted text-muted-foreground',
  cancelled: 'bg-muted text-muted-foreground',
}

export const ORDER_STATUSES = ['booked', 'ready', 'delivered', 'cancelled'] as const satisfies readonly OrderStatus[]

/** The steps an order moves through on the order page. Cancelled is off to the side. */
export const STATUS_STEPS = ['booked', 'ready', 'delivered'] as const satisfies readonly OrderStatus[]
export type StatusStep = (typeof STATUS_STEPS)[number]

/** Delivered and cancelled orders cannot be edited. */
export function isLocked(status: OrderStatus): boolean {
  return status === 'delivered' || status === 'cancelled'
}
