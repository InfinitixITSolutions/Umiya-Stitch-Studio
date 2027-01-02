import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { OrderForm, OrderFormSkeleton } from '@/components/order-form/order-form'
import { PageHeader } from '@/components/page-header'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { todayIso } from '@/lib/dates'
import { formatMobile } from '@/lib/mobile'
import { getCustomer, getMeasurementBaselines } from '@/server/customers'
import { listGarments } from '@/server/garments'
import { getDb } from '@/server/db'
import { getOrderFlow, getPricingMode } from '@/server/settings'
import { listTailors } from '@/server/tailors'

export const metadata: Metadata = { title: 'New order · Umiya Cutpiece' }

type Props = PageProps<'/orders/new'>

/**
 * A new order. `?account=` (and `?person=`) come from the customer page; without them
 * (the New order button) the customer is found first.
 */
export default function NewOrderPage({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="New order" backHref="/" />
          <OrderFormSkeleton />
        </>
      }
    >
      <NewOrder searchParams={searchParams} />
    </Suspense>
  )
}

async function NewOrder({ searchParams }: Pick<Props, 'searchParams'>) {
  const query = await searchParams
  const accountId = typeof query.account === 'string' ? query.account : null
  if (!accountId) return <PickCustomer />

  const db = await getDb()
  const customer = await getCustomer(db, accountId)
  if (!customer) notFound()

  const customerHref = `/customers/${accountId}`
  if (customer.people.length === 0) {
    return (
      <>
        <PageHeader title="New order" subtitle={formatMobile(customer.mobile)} backHref={customerHref} />
        <main className="grid gap-4 px-4 py-6">
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
            No family members on this number. Add one first.
          </p>
          <Button asChild variant="outline" size="lg">
            <Link href={customerHref}>Open customer</Link>
          </Button>
        </main>
      </>
    )
  }

  const people = customer.people.map((person) => ({ id: person.id, name: person.name }))
  const requested = typeof query.person === 'string' ? query.person : null
  const initialPersonId = people.find((person) => person.id === requested)?.id ?? people[0].id
  const [garments, tailors, pricing, flow, baselines] = await Promise.all([
    listGarments(db),
    listTailors(db),
    getPricingMode(db),
    getOrderFlow(db),
    getMeasurementBaselines(
      db,
      people.map((person) => person.id),
    ),
  ])

  return (
    <>
      <PageHeader title="New order" subtitle={formatMobile(customer.mobile)} backHref={`${customerHref}?person=${initialPersonId}`} />
      <OrderForm
        // Another family member or customer, or a changed setting, is a fresh form (this page stays mounted between visits).
        key={`${accountId}:${initialPersonId}:${pricing}:${flow}`}
        mode="new"
        accountId={accountId}
        people={people}
        personNames={Object.fromEntries(people.map((person) => [person.id, person.name]))}
        garments={garments}
        tailors={tailors}
        baselines={baselines}
        initialPersonId={initialPersonId}
        today={todayIso()}
        pricing={pricing}
        flow={flow}
      />
    </>
  )
}

function PickCustomer() {
  return (
    <>
      <PageHeader title="New order" backHref="/" />
      <main className="grid gap-4 px-4 py-4">
        <p className="text-muted-foreground">Who is the order for? Search by mobile or name.</p>
        <SearchBox autoFocus target="new-order" />
      </main>
    </>
  )
}
