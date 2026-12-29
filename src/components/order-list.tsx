import { ChevronRightIcon } from 'lucide-react'
import Link from 'next/link'
import { BalanceBadge } from '@/components/balance-badge'
import { StatusChip } from '@/components/status-chip'
import { Skeleton } from '@/components/ui/skeleton'
import { formatShortDate } from '@/lib/dates'
import { formatMobile } from '@/lib/mobile'
import {
  ORDER_FILTER_LABEL,
  ORDER_FILTERS,
  ORDERS_PAGE_SIZE,
  ordersHref,
  type ListedOrder,
  type OrderFilter,
} from '@/lib/order-list'
import { cn } from '@/lib/utils'

const EMPTY: Record<OrderFilter, string> = {
  all: 'No orders yet.',
  open: 'No open orders. All caught up.',
  delivered: 'No delivered orders yet.',
  cancelled: 'No cancelled orders.',
}

type Props = {
  orders: ListedOrder[]
  filter: OrderFilter
  /** Whether there are older orders than the ones in `orders`. */
  hasMore: boolean
  /** How many orders were asked for: "Show more" asks for one more page. */
  limit: number
}

/** Every order, newest first, with filter chips and "Show more". Each filter and page is a link, so it needs no script. */
export function OrderList({ orders, filter, hasMore, limit }: Props) {
  return (
    <div className="grid gap-4">
      <FilterBar filter={filter} />
      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">{EMPTY[filter]}</p>
      ) : (
        <>
          <ul aria-label="Orders" className="divide-y overflow-hidden rounded-xl border bg-card">
            {orders.map((order) => (
              <li key={order.orderId}>
                <OrderRow order={order} />
              </li>
            ))}
          </ul>
          <div className="grid justify-items-center gap-2">
            <p className="text-sm text-muted-foreground">{`Showing ${orders.length} ${orders.length === 1 ? 'order' : 'orders'}`}</p>
            {hasMore && (
              <Link
                href={ordersHref(filter, limit + ORDERS_PAGE_SIZE)}
                className="inline-flex h-11 items-center rounded-full border border-input bg-background px-6 text-base font-medium active:bg-muted"
              >
                Show more
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function FilterBar({ filter }: { filter: OrderFilter }) {
  return (
    <nav aria-label="Filter orders" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {ORDER_FILTERS.map((option) => {
        const on = option === filter
        return (
          <Link
            key={option}
            // A filter starts again at the first page.
            href={ordersHref(option, ORDERS_PAGE_SIZE)}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-base font-medium whitespace-nowrap transition-colors',
              on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background active:bg-muted',
            )}
          >
            {ORDER_FILTER_LABEL[option]}
          </Link>
        )
      })}
    </nav>
  )
}

function OrderRow({ order }: { order: ListedOrder }) {
  const open = order.status === 'booked' || order.status === 'ready'
  return (
    <Link href={`/orders/${order.orderId}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted">
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2">
          <span className="font-semibold tabular-nums">#{order.slipNo}</span>
          <span className="truncate">{order.names.length > 0 ? order.names.join(', ') : formatMobile(order.mobile)}</span>
        </p>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <StatusChip status={order.status} />
          {/* While open, what matters is when it is due; once finished, when it was booked. */}
          <span className="truncate">{open ? `Due ${formatShortDate(order.deliveryDate)}` : `Booked ${formatShortDate(order.bookingDate)}`}</span>
        </p>
      </div>
      {order.status !== 'cancelled' && <BalanceBadge totalPaise={order.totalPaise} paidPaise={order.paidPaise} />}
      <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

export function OrderListSkeleton() {
  return (
    <div aria-hidden className="grid gap-4">
      <div className="flex gap-2">
        <Skeleton className="h-11 w-16 rounded-full" />
        <Skeleton className="h-11 w-20 rounded-full" />
        <Skeleton className="h-11 w-24 rounded-full" />
      </div>
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </div>
  )
}
