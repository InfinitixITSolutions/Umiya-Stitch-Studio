import { ChevronRightIcon, PhoneIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { BalanceBadge } from '@/components/balance-badge'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDay, formatShortDate, shopDateOf, todayIso } from '@/lib/dates'
import { summarizeValues } from '@/lib/measurement-values'
import { formatMobile } from '@/lib/mobile'
import { STATUS_LABEL, STATUS_TONE } from '@/lib/order-status'
import { cn } from '@/lib/utils'
import {
  getCurrentMeasurements,
  getCustomer,
  listPersonItems,
  listPersonOrders,
  type Customer as CustomerData,
  type CustomerPerson,
  type PersonOrder,
} from '@/server/customers'
import { listGarments } from '@/server/garments'
import { createClient } from '@/server/supabase'
import { AddMember } from './add-member'
import { PersonMenu } from './person-menu'

type Props = PageProps<'/customers/[accountId]'>

/** One mobile number (account) and its family. `?person=` picks the family member shown. */
export default function CustomerPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<CustomerSkeleton />}>
      <Customer params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Customer({ params, searchParams }: Pick<Props, 'params' | 'searchParams'>) {
  const [{ accountId }, query] = await Promise.all([params, searchParams])
  const db = await createClient()
  const customer = await getCustomer(db, accountId)
  if (!customer) notFound()

  const selected = customer.people.find((person) => person.id === query.person) ?? customer.people[0] ?? null

  return (
    <>
      <PageHeader
        title={selected?.name ?? formatMobile(customer.mobile)}
        subtitle={selected ? `Customer #${selected.customerNo}` : undefined}
        backHref="/"
        action={selected && <PersonMenu accountId={customer.accountId} person={{ id: selected.id, name: selected.name }} />}
      />
      <main className="grid gap-6 px-4 py-4">
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a href={`tel:+91${customer.mobile}`} className="flex items-center gap-2 py-1 text-lg font-semibold text-primary tabular-nums">
              <PhoneIcon aria-hidden className="size-5" />
              {formatMobile(customer.mobile)}
            </a>
            {customer.altMobile && (
              <a href={`tel:+91${customer.altMobile}`} className="py-1 text-muted-foreground tabular-nums">
                {`Also ${formatMobile(customer.altMobile)}`}
              </a>
            )}
          </div>
          <FamilyRow customer={customer} selectedId={selected?.id ?? null} />
        </div>

        {selected ? (
          <PersonDetails accountId={customer.accountId} person={selected} />
        ) : (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
            No family members on this number. Add one above.
          </p>
        )}
      </main>

      {selected && (
        <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
          <Button asChild size="lg" className="w-full">
            <Link href={`/orders/new?account=${customer.accountId}&person=${selected.id}`}>
              <span className="truncate">New order for {selected.name}</span>
            </Link>
          </Button>
        </div>
      )}
    </>
  )
}

function FamilyRow({ customer, selectedId }: { customer: CustomerData; selectedId: string | null }) {
  return (
    <nav aria-label="Family" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {customer.people.map((person) => {
        const current = person.id === selectedId
        return (
          <Link
            key={person.id}
            href={`/customers/${customer.accountId}?person=${person.id}`}
            replace
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex h-11 shrink-0 items-center rounded-full border px-4 font-medium whitespace-nowrap',
              current ? 'border-primary bg-primary text-primary-foreground' : 'bg-background active:bg-muted',
            )}
          >
            {person.name}
          </Link>
        )
      })}
      <AddMember accountId={customer.accountId} />
    </nav>
  )
}

async function PersonDetails({ accountId, person }: { accountId: string; person: CustomerPerson }) {
  const db = await createClient()
  const [garments, current, orders] = await Promise.all([
    listGarments(db),
    getCurrentMeasurements(db, person.id),
    listPersonOrders(db, person.id),
  ])
  const lastOrder = orders.find((order) => order.status !== 'cancelled') ?? null
  const lastItems = lastOrder ? await listPersonItems(db, lastOrder.orderId, person.id) : []
  const today = todayIso()

  return (
    <>
      {lastOrder && (
        <section aria-label="Last order" className="grid gap-2">
          <h2 className="px-1 text-base font-semibold">Last order</h2>
          <Link href={`/orders/${lastOrder.orderId}`} className="grid gap-1 rounded-xl border bg-card px-4 py-3 active:bg-muted">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2">
                <span className="text-lg font-semibold tabular-nums">#{lastOrder.slipNo}</span>
                <StatusChip status={lastOrder.status} />
              </p>
              <BalanceBadge totalPaise={lastOrder.totalPaise} paidPaise={lastOrder.paidPaise} />
            </div>
            <p className="text-sm text-muted-foreground">
              {`Booked ${formatShortDate(lastOrder.bookingDate, today)} · Delivery ${formatDay(lastOrder.deliveryDate)}`}
            </p>
            {lastItems.length > 0 && (
              <p className="truncate">{lastItems.map((item) => (item.qty > 1 ? `${item.name} ×${item.qty}` : item.name)).join(' · ')}</p>
            )}
          </Link>
        </section>
      )}

      <section aria-label="Measurements" className="grid gap-2">
        <h2 className="px-1 text-base font-semibold">Measurements</h2>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {garments.map((garment) => {
            const set = current.get(garment.id)
            const summary = set ? summarizeValues(garment.fields, set.values) : ''
            return (
              <li key={garment.id}>
                <Link
                  href={`/customers/${accountId}/people/${person.id}/garments/${garment.id}`}
                  className="flex items-center gap-3 px-4 py-3 active:bg-muted"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{garment.name}</span>
                      {set && summary && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {`Updated ${formatShortDate(shopDateOf(set.takenAt), today)}`}
                        </span>
                      )}
                    </p>
                    <p className={cn('text-sm', summary ? 'text-foreground' : 'text-muted-foreground')}>
                      {summary || 'Not measured yet'}
                    </p>
                  </div>
                  <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-label="All orders" className="grid gap-2">
        <h2 className="px-1 text-base font-semibold">All orders</h2>
        {orders.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-5 text-center text-muted-foreground">No orders yet.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {orders.map((order) => (
              <li key={order.orderId}>
                <OrderRow order={order} today={today} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function OrderRow({ order, today }: { order: PersonOrder; today: string }) {
  return (
    <Link href={`/orders/${order.orderId}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="font-semibold tabular-nums">#{order.slipNo}</span>
          <StatusChip status={order.status} />
        </p>
        <p className="text-sm text-muted-foreground">{formatShortDate(order.bookingDate, today)}</p>
      </div>
      {order.status !== 'cancelled' && <BalanceBadge totalPaise={order.totalPaise} paidPaise={order.paidPaise} />}
      <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

function StatusChip({ status }: { status: PersonOrder['status'] }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold', STATUS_TONE[status])}>
      {STATUS_LABEL[status]}
    </span>
  )
}

function CustomerSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-3 px-4">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="mt-3 h-5 w-32" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  )
}
