import type { OrderStatus } from '@/lib/order-status'

/** One row of the Orders page. */
export type ListedOrder = {
  orderId: string
  slipNo: number
  accountId: string
  mobile: string
  names: string[]
  bookingDate: string
  deliveryDate: string
  status: OrderStatus
  /** What is still to be paid; negative when a refund is due. */
  balancePaise: number
}

export const ORDER_FILTERS = ['all', 'open', 'delivered', 'cancelled'] as const
export type OrderFilter = (typeof ORDER_FILTERS)[number]

export const ORDER_FILTER_LABEL: Record<OrderFilter, string> = {
  all: 'All',
  open: 'Open',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

/** Orders shown at first, and added by each "Show more". */
export const ORDERS_PAGE_SIZE = 30
/** The most one request lists, so a typed-in `?limit=` cannot ask for the whole table. */
const MAX_ORDERS = 1500

const STATUSES: Record<OrderFilter, OrderStatus[]> = {
  all: ['booked', 'ready', 'delivered', 'cancelled'],
  open: ['booked', 'ready'],
  delivered: ['delivered'],
  cancelled: ['cancelled'],
}

export function statusesOf(filter: OrderFilter): OrderStatus[] {
  return STATUSES[filter]
}

/** `?filter=` from the address bar; anything that is not one of the four means All. */
export function parseOrderFilter(raw: string | string[] | undefined): OrderFilter {
  return ORDER_FILTERS.find((filter) => filter === raw) ?? 'all'
}

/** `?limit=` from the address bar, as whole pages between one page and the cap. */
export function parseOrderLimit(raw: string | string[] | undefined): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return ORDERS_PAGE_SIZE
  const pages = Math.floor(Number(raw) / ORDERS_PAGE_SIZE)
  return Math.min(MAX_ORDERS, Math.max(ORDERS_PAGE_SIZE, pages * ORDERS_PAGE_SIZE))
}

/** The address of the Orders page for a filter and a number of orders, leaving out what is the default. */
export function ordersHref(filter: OrderFilter, limit: number): string {
  const query = new URLSearchParams()
  if (filter !== 'all') query.set('filter', filter)
  if (limit !== ORDERS_PAGE_SIZE) query.set('limit', String(limit))
  const text = query.toString()
  return text ? `/orders?${text}` : '/orders'
}
