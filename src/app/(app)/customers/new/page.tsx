import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { formatMobile, normalizeMobile } from '@/lib/mobile'
import { NewCustomerForm } from './new-customer-form'

export const metadata: Metadata = { title: 'New customer · Umiya Stitch Studio' }

/**
 * Add a customer. Search sends ?mobile= (an unknown number) or ?name= (an unknown name) to prefill,
 * and ?then=order when the customer is being added to book an order.
 */
export default function NewCustomerPage({ searchParams }: PageProps<'/customers/new'>) {
  return (
    <>
      <PageHeader title="New customer" backHref="/" />
      <Suspense fallback={<FormSkeleton />}>
        <PrefilledForm searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function PrefilledForm({ searchParams }: Pick<PageProps<'/customers/new'>, 'searchParams'>) {
  const params = await searchParams
  const mobile = typeof params.mobile === 'string' ? normalizeMobile(params.mobile) : null
  const initialMobile = mobile ? formatMobile(mobile) : ''
  const initialName = typeof params.name === 'string' ? params.name.trim().slice(0, 80) : ''
  const thenOrder = params.then === 'order'
  // A different prefill is a fresh form (the page stays mounted between visits).
  return (
    <NewCustomerForm
      key={`${initialMobile}|${initialName}|${thenOrder}`}
      initialMobile={initialMobile}
      initialName={initialName}
      thenOrder={thenOrder}
    />
  )
}

function FormSkeleton() {
  return (
    <div aria-hidden className="grid gap-5 px-4 py-5">
      <Skeleton className="h-[4.75rem] w-full" />
      <Skeleton className="h-[4.75rem] w-full" />
      <Skeleton className="h-[4.75rem] w-full" />
    </div>
  )
}
