import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { BalanceBadge } from '@/components/balance-badge'
import { PageHeader } from '@/components/page-header'
import { StatusChip } from '@/components/status-chip'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { deliveryTone, formatDay, todayIso } from '@/lib/dates'
import { summarizeSnapshot } from '@/lib/measurement-values'
import { formatMobile } from '@/lib/mobile'
import { formatRupees } from '@/lib/money'
import { cn } from '@/lib/utils'
import { getOrder, isLocked, type OrderDetail } from '@/server/orders'
import { createClient } from '@/server/supabase'

export const metadata: Metadata = { title: 'Order · Umiya Stitch Studio' }

type Props = PageProps<'/orders/[orderId]'>

/** One order (slip): who it is for, dates, what is being made with its measurements, and what is due. */
export default function OrderPage({ params }: Props) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <Order params={params} />
    </Suspense>
  )
}

const TONE_CLASS = { overdue: 'text-destructive', today: 'text-amber-700', soon: '', later: '' } as const

async function Order({ params }: Pick<Props, 'params'>) {
  const { orderId } = await params
  const db = await createClient()
  const order = await getOrder(db, orderId)
  if (!order) notFound()

  const today = todayIso()
  const people = uniquePeople(order)
  const showPeople = people.length > 1
  const open = !isLocked(order.status)

  return (
    <>
      <PageHeader title={`Slip #${order.slipNo}`} subtitle={formatMobile(order.mobile)} backHref={`/customers/${order.accountId}`} />
      <main className="grid gap-5 px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {people.map((person) => (
            <Link
              key={person.id}
              href={`/customers/${order.accountId}?person=${person.id}`}
              className="py-1 text-lg font-semibold text-primary"
            >
              {person.name}
            </Link>
          ))}
          <StatusChip status={order.status} />
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl border bg-card p-4">
          <div>
            <dt className="text-sm text-muted-foreground">Booked</dt>
            <dd className="font-semibold">{formatDay(order.bookingDate)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Delivery</dt>
            <dd className={cn('font-semibold', open && TONE_CLASS[deliveryTone(order.deliveryDate, today)])}>
              {formatDay(order.deliveryDate)}
            </dd>
          </div>
        </dl>

        <section aria-label="Amount" className="grid gap-2 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{`Total ${formatRupees(order.totalPaise)} · Paid ${formatRupees(order.paidPaise)}`}</p>
            {order.status !== 'cancelled' && (
              <BalanceBadge totalPaise={order.totalPaise} paidPaise={order.paidPaise} className="h-9 px-3 text-base" />
            )}
          </div>
          {order.adjustmentPaise !== 0 && (
            <p className="text-sm text-muted-foreground">
              {order.adjustmentPaise < 0
                ? `Includes a discount of ${formatRupees(-order.adjustmentPaise)}`
                : `Includes an extra ${formatRupees(order.adjustmentPaise)}`}
            </p>
          )}
        </section>

        <section aria-label="Items" className="grid gap-2">
          <h2 className="px-1 text-base font-semibold">Items</h2>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {order.items.map((item) => {
              const measurements = item.snapshot ? summarizeSnapshot(item.snapshot) : ''
              return (
                <li key={item.id} className="grid gap-1 px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 font-semibold">
                      {item.name}
                      {item.qty > 1 && <span className="tabular-nums">{` ×${item.qty}`}</span>}
                      {showPeople && <span className="font-normal text-muted-foreground">{` · ${item.personName}`}</span>}
                    </p>
                    <p className="shrink-0 tabular-nums">{formatRupees(item.qty * item.ratePaise)}</p>
                  </div>
                  {item.qty > 1 && (
                    <p className="text-sm text-muted-foreground tabular-nums">{`${item.qty} × ${formatRupees(item.ratePaise)}`}</p>
                  )}
                  {measurements && <p className="text-sm">{measurements}</p>}
                  {item.garmentTypeId && !measurements && <p className="text-sm text-muted-foreground">No measurements on this piece</p>}
                </li>
              )
            })}
          </ul>
        </section>

        {order.notes && (
          <section aria-label="Notes" className="grid gap-2">
            <h2 className="px-1 text-base font-semibold">Notes</h2>
            <p className="rounded-xl border bg-card px-4 py-3 whitespace-pre-line">{order.notes}</p>
          </section>
        )}
      </main>

      {open && (
        <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link href={`/orders/${order.orderId}/edit`}>Edit</Link>
          </Button>
        </div>
      )}
    </>
  )
}

function uniquePeople(order: OrderDetail): { id: string; name: string }[] {
  const seen = new Map<string, string>()
  for (const item of order.items) if (!seen.has(item.personId)) seen.set(item.personId, item.personName)
  return [...seen].map(([id, name]) => ({ id, name }))
}

function OrderSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-3 px-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  )
}
