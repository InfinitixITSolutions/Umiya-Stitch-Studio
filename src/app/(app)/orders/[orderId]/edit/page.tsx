import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { OrderForm, OrderFormSkeleton } from '@/components/order-form/order-form'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { todayIso } from '@/lib/dates'
import { snapshotValues, type StoredValues } from '@/lib/measurement-values'
import { formatMobile } from '@/lib/mobile'
import { groupKey, sheetBaselines } from '@/lib/order-draft'
import { isLocked } from '@/lib/order-status'
import { getCustomer, getMeasurementBaselines } from '@/server/customers'
import { listGarments } from '@/server/garments'
import { getOrder } from '@/server/orders'
import { getDb } from '@/server/db'
import { listTailors } from '@/server/tailors'

export const metadata: Metadata = { title: 'Edit order · Umiya Cutpiece' }

type Props = PageProps<'/orders/[orderId]/edit'>

/** Change an open order: items, measurements, dates, discount and notes (payments are on the order page). */
export default function EditOrderPage({ params }: Props) {
  return (
    <Suspense fallback={<OrderFormSkeleton />}>
      <EditOrder params={params} />
    </Suspense>
  )
}

async function EditOrder({ params }: Pick<Props, 'params'>) {
  const { orderId } = await params
  const db = await getDb()
  const order = await getOrder(db, orderId)
  if (!order) notFound()

  const orderHref = `/orders/${order.orderId}`
  const title = `Edit slip #${order.slipNo}`

  if (isLocked(order.status)) {
    return (
      <>
        <PageHeader title={title} backHref={orderHref} />
        <main className="grid gap-4 px-4 py-6">
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
            {order.status === 'delivered' ? "This order is delivered and can't be edited" : "This order is cancelled and can't be edited"}
          </p>
          <Button asChild variant="outline" size="lg">
            <Link href={orderHref}>Back to the order</Link>
          </Button>
        </main>
      </>
    )
  }

  const customer = await getCustomer(db, order.accountId)
  const people = (customer?.people ?? []).map((person) => ({ id: person.id, name: person.name }))
  // Lines may belong to someone archived or moved since: keep their names.
  const personNames = Object.fromEntries([
    ...order.items.map((item) => [item.personId, item.personName] as const),
    ...people.map((person) => [person.id, person.name] as const),
  ])
  const [garments, tailors, current] = await Promise.all([
    listGarments(db),
    listTailors(db),
    getMeasurementBaselines(db, Object.keys(personNames)),
  ])

  // A piece on this order starts from the measurements saved with it; a garment added now
  // starts from the person's current measurements.
  const saved: Record<string, StoredValues> = {}
  for (const item of order.items) {
    if (!item.garmentTypeId) continue
    const key = groupKey(item.personId, item.garmentTypeId)
    saved[key] ??= item.snapshot ? snapshotValues(item.snapshot) : {}
  }

  return (
    <>
      <PageHeader title={title} subtitle={formatMobile(order.mobile)} backHref={orderHref} />
      <OrderForm
        // A changed order (saved here or elsewhere) is a fresh form.
        key={order.updatedAt}
        mode="edit"
        accountId={order.accountId}
        people={people}
        personNames={personNames}
        garments={garments}
        tailors={tailors}
        baselines={order.sheet ? sheetBaselines(order.sheet, current, garments) : { ...current, ...saved }}
        // An order is edited the way it was made, whatever the shop setting is now.
        flow={order.sheet ? 'simple' : 'detailed'}
        onSheet={order.sheet?.map((person) => person.personId)}
        initialPersonId={people.find((person) => person.id === order.items[0]?.personId)?.id ?? people[0]?.id ?? order.items[0].personId}
        today={todayIso()}
        // An order keeps the way it was priced, whatever the shop setting is now.
        pricing={order.fixedTotalPaise === null ? 'item' : 'total'}
        order={{
          orderId: order.orderId,
          slipNo: order.slipNo,
          bookingDate: order.bookingDate,
          deliveryDate: order.deliveryDate,
          adjustmentPaise: order.adjustmentPaise,
          fixedTotalPaise: order.fixedTotalPaise,
          tailorId: order.tailorId,
          tailorName: order.tailorName,
          notes: order.notes,
          paidPaise: order.paidPaise,
          items: order.items.map((item) => ({
            id: item.id,
            personId: item.personId,
            garmentTypeId: item.garmentTypeId,
            itemName: item.name,
            qty: item.qty,
            // A rate that was never set (₹0) shows as an empty box, as when the order was booked.
            ratePaise: item.ratePaise === 0 ? null : item.ratePaise,
            notes: item.notes,
          })),
        }}
      />
    </>
  )
}
