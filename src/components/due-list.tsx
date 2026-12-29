import { ChevronRightIcon } from 'lucide-react'
import Link from 'next/link'
import { BalanceBadge } from '@/components/balance-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { deliveryTone, formatDay, todayIso, type DeliveryTone } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { listDueOrders } from '@/server/orders'
import { getDb } from '@/server/db'

const TONE_CLASS: Record<DeliveryTone, string> = {
  overdue: 'text-red-700',
  today: 'text-amber-700',
  soon: 'text-amber-700',
  later: 'text-muted-foreground',
}

function dueLabel(tone: DeliveryTone, deliveryDate: string): string {
  if (tone === 'today') return 'Today'
  if (tone === 'overdue') return `Overdue · ${formatDay(deliveryDate)}`
  return formatDay(deliveryDate)
}

/** Open orders on the home screen, overdue first, each with what is still to be paid. */
export async function DueList() {
  const db = await getDb()
  const orders = await listDueOrders(db)
  const today = todayIso()

  return (
    <section aria-label="Due for delivery" className="grid gap-2">
      <h2 className="flex items-baseline justify-between px-1 text-base font-semibold">
        Due for delivery
        {orders.length > 0 && <span className="text-sm font-normal text-muted-foreground">{orders.length}</span>}
      </h2>
      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">Nothing due. All caught up.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {orders.map((order) => {
            const tone = deliveryTone(order.deliveryDate, today)
            return (
              <li key={order.orderId}>
                <Link href={`/orders/${order.orderId}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline gap-2">
                      <span className="font-semibold tabular-nums">#{order.slipNo}</span>
                      <span className="truncate">{order.names.join(', ')}</span>
                    </p>
                    <p className={cn('text-sm font-medium', TONE_CLASS[tone])}>
                      {dueLabel(tone, order.deliveryDate)}
                      {order.status === 'ready' && <span className="text-green-700"> · Ready</span>}
                    </p>
                  </div>
                  <BalanceBadge totalPaise={order.totalPaise} paidPaise={order.paidPaise} />
                  <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function DueListSkeleton() {
  return (
    <div aria-hidden className="grid gap-2">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </div>
  )
}
