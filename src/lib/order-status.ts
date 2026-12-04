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
