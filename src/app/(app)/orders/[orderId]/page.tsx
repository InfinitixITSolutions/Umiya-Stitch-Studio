import { ChevronDownIcon, PrinterIcon, RulerIcon } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { BalanceBadge } from '@/components/balance-badge'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { deliveryTone, formatDay, relativeDay, shopDateOf, todayIso } from '@/lib/dates'
import { displayValue, summarizeSnapshot, type Snapshot } from '@/lib/measurement-values'
import { formatMobile } from '@/lib/mobile'
import { formatRupees, isUnpriced } from '@/lib/money'
import { isLocked } from '@/lib/order-status'
import { cn } from '@/lib/utils'
import { getOrder, type OrderDetail, type OrderItemDetail } from '@/server/orders'
import { getSlipSettings, type SlipSettings } from '@/server/settings'
import { getDb } from '@/server/db'
import { DeliveredSwitch } from './delivered-switch'
import { OrderBar } from './order-bar'
import { OrderMenu } from './order-menu'
import { PaymentList } from './payment-list'
import { SheetSection } from './sheet-section'
import { StatusStepper } from './status-stepper'

export const metadata: Metadata = { title: 'Order · Umiya Cutpiece' }

type Props = PageProps<'/orders/[orderId]'>

/**
 * One order (slip): who it is for, its status, dates and what is due, the pieces with their
 * measurements, and the payments. Status, deliveries and payments are changed right here.
 */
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
  const db = await getDb()
  const [order, slip] = await Promise.all([getOrder(db, orderId), getSlipSettings(db)])
  if (!order) notFound()

  const today = todayIso()
  const people = uniquePeople(order)
  const severalPeople = people.length > 1
  const cancelled = order.status === 'cancelled'
  const editable = !isLocked(order.status)
  const tone = TONE_CLASS[deliveryTone(order.deliveryDate, today)]

  return (
    <>
      <PageHeader
        title={`Slip #${order.slipNo}`}
        subtitle={formatMobile(order.mobile)}
        backHref={`/customers/${order.accountId}`}
        action={<OrderMenu orderId={order.orderId} slipNo={order.slipNo} paidPaise={order.paidPaise} canCancel={editable} />}
      />
      <main className="grid grid-cols-1 gap-5 px-4 py-4">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {people.map((person) => (
            <Link
              key={person.id}
              href={`/customers/${order.accountId}?person=${person.id}`}
              className="max-w-full py-1 text-lg font-semibold wrap-anywhere text-primary"
            >
              {person.name}
            </Link>
          ))}
        </div>

        {order.status === 'cancelled' ? (
          <p className="rounded-xl border border-dashed px-4 py-3 text-center font-medium text-muted-foreground">
            This order was cancelled
          </p>
        ) : (
          <StatusStepper
            orderId={order.orderId}
            slipNo={order.slipNo}
            status={order.status}
            duePaise={Math.max(order.balancePaise, 0)}
            unpriced={isUnpriced(order.totalPaise)}
            deliveredOn={deliveredDay(order)}
          />
        )}

        <div className="grid grid-cols-2 gap-3">
          <dl className="grid content-start gap-0.5 rounded-xl border bg-card px-4 py-3">
            <dt className="text-sm text-muted-foreground">Booked</dt>
            <dd className="font-semibold">{formatDay(order.bookingDate)}</dd>
          </dl>
          <dl className="grid content-start gap-0.5 rounded-xl border bg-card px-4 py-3">
            <dt className="text-sm text-muted-foreground">Delivery</dt>
            <dd className={cn('font-semibold', editable && tone)}>{formatDay(order.deliveryDate)}</dd>
            {editable && <dd className={cn('text-sm', tone || 'text-muted-foreground')}>{relativeDay(order.deliveryDate, today)}</dd>}
          </dl>
        </div>

        {order.tailorName && (
          <dl className="flex items-baseline justify-between gap-3 rounded-xl border bg-card px-4 py-3">
            <dt className="text-sm text-muted-foreground">Tailor</dt>
            <dd className="min-w-0 text-right font-semibold wrap-anywhere">{order.tailorName}</dd>
          </dl>
        )}

        <section aria-label="Amount" className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
          <div className="grid min-w-0 gap-0.5">
            <p className="font-semibold tabular-nums">{isUnpriced(order.totalPaise) ? 'Amount not set yet' : `Total ${formatRupees(order.totalPaise)}`}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{`Paid ${formatRupees(order.paidPaise)}`}</p>
            {order.adjustmentPaise !== 0 && (
              <p className="text-sm text-muted-foreground">
                {order.adjustmentPaise < 0
                  ? `After a discount of ${formatRupees(-order.adjustmentPaise)}`
                  : `With an extra ${formatRupees(order.adjustmentPaise)}`}
              </p>
            )}
          </div>
          {!cancelled && <BalanceBadge totalPaise={order.totalPaise} paidPaise={order.paidPaise} className="h-11 px-4 text-lg" />}
        </section>

        <section aria-label="Items" className="grid gap-2">
          <h2 className="px-1 text-base font-semibold">Items</h2>
          <ul className="grid gap-3">
            {order.items.map((item) => (
              <li key={item.id}>
                <ItemCard
                  item={item}
                  priced={order.fixedTotalPaise === null}
                  showPerson={severalPeople}
                  ownMeasurements={!order.sheet}
                  canDeliver={!cancelled}
                  completesUnpriced={
                    isUnpriced(order.totalPaise) && item.deliveredAt === null && order.items.every((other) => other.id === item.id || other.deliveredAt !== null)
                  }
                />
              </li>
            ))}
          </ul>
        </section>

        {order.sheet && <SheetSection sheet={order.sheet} />}

        <section aria-label="Payments" className="grid gap-2">
          <h2 className="px-1 text-base font-semibold">Payments</h2>
          <PaymentList payments={order.payments} />
        </section>

        {!cancelled && (slip.printEnabled || slip.shareEnabled) && (
          <Button asChild variant="outline" size="lg">
            <Link href={`/orders/${order.orderId}/slip`}>
              <PrinterIcon aria-hidden />
              {slipLinkLabel(slip)}
            </Link>
          </Button>
        )}

        {order.notes && (
          <section aria-label="Notes" className="grid gap-2">
            <h2 className="px-1 text-base font-semibold">Notes</h2>
            <p className="rounded-xl border bg-card px-4 py-3 wrap-anywhere whitespace-pre-line">{order.notes}</p>
          </section>
        )}
      </main>

      {!cancelled && <OrderBar orderId={order.orderId} duePaise={Math.max(order.balancePaise, 0)} unpriced={isUnpriced(order.totalPaise)} canEdit={editable} />}
    </>
  )
}

/** One piece (or line) of the order: what it is, its price, its measurements, and whether it has gone. */
function ItemCard({
  item,
  priced,
  showPerson,
  ownMeasurements,
  canDeliver,
  completesUnpriced,
}: {
  item: OrderItemDetail
  /** False when the whole order has one total: the pieces carry no price. */
  priced: boolean
  showPerson: boolean
  /** False on a Simple order: the whole sheet is shown once, below the pieces. */
  ownMeasurements: boolean
  canDeliver: boolean
  completesUnpriced: boolean
}) {
  const details = [showPerson && item.personName, priced && item.qty > 1 && item.ratePaise > 0 && `${item.qty} × ${formatRupees(item.ratePaise)}`].filter(Boolean)
  const hasMeasurements = item.snapshot !== null && summarizeSnapshot(item.snapshot) !== ''

  return (
    <div
      role="group"
      aria-label={showPerson ? `${item.name} for ${item.personName}` : item.name}
      className="grid gap-2 rounded-xl border bg-card px-4 pt-3 pb-1"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-lg font-semibold">
          {item.name}
          {item.qty > 1 && <span className="tabular-nums">{` ×${item.qty}`}</span>}
        </p>
        {priced && <p className="shrink-0 font-semibold tabular-nums">{item.ratePaise === 0 ? 'Not set' : formatRupees(item.qty * item.ratePaise)}</p>}
      </div>
      {details.length > 0 && <p className="-mt-1 text-sm text-muted-foreground tabular-nums">{details.join(' · ')}</p>}
      {item.notes && <p className="text-sm wrap-anywhere">{item.notes}</p>}
      {ownMeasurements && item.snapshot && hasMeasurements && <Measurements snapshot={item.snapshot} />}
      {ownMeasurements && item.garmentTypeId && !hasMeasurements && <p className="text-sm text-muted-foreground">No measurements on this piece</p>}
      {canDeliver ? <DeliveredSwitch itemId={item.id} deliveredAt={item.deliveredAt} completesUnpriced={completesUnpriced} /> : <div className="h-2" />}
    </div>
  )
}

/** The measurements saved with a piece: one line when closed, big values when opened for cutting. */
function Measurements({ snapshot }: { snapshot: Snapshot }) {
  const fields = snapshot.fields.flatMap((field) => {
    const shown = displayValue(field.type, field.value)
    return shown ? [{ id: field.id, label: field.label, shown }] : []
  })

  return (
    <details className="group rounded-lg bg-muted/60">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
        <RulerIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {/* line-clamp, not truncate: text that cannot wrap would widen the page past the screen. */}
        <span className="line-clamp-1 min-w-0 flex-1 break-all group-open:hidden">{summarizeSnapshot(snapshot)}</span>
        <span className="hidden flex-1 font-medium group-open:inline">Measurements</span>
        <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-3 pt-1 pb-3">
        {fields.map((field) => (
          <div key={field.id} className="min-w-0">
            <dt className="text-sm wrap-anywhere text-muted-foreground">{field.label}</dt>
            <dd className="text-xl font-semibold wrap-anywhere tabular-nums">{field.shown}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

/** The slip button says what it offers: only what is switched on in Settings. */
function slipLinkLabel({ printEnabled, shareEnabled }: SlipSettings): string {
  if (printEnabled && shareEnabled) return 'Print / Share'
  return printEnabled ? 'Print slip' : 'Share slip'
}

function uniquePeople(order: OrderDetail): { id: string; name: string }[] {
  const seen = new Map<string, string>()
  for (const item of order.items) if (!seen.has(item.personId)) seen.set(item.personId, item.personName)
  return [...seen].map(([id, name]) => ({ id, name }))
}

/** The shop day the last piece went, for a delivered order. */
function deliveredDay(order: OrderDetail): string | null {
  if (order.status !== 'delivered') return null
  let last: string | null = null
  for (const item of order.items) {
    if (item.deliveredAt && (!last || Date.parse(item.deliveredAt) > Date.parse(last))) last = item.deliveredAt
  }
  return last ? shopDateOf(last) : null
}

function OrderSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-4 px-4">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-16 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  )
}
