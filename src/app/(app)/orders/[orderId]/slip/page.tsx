import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { getOrder } from '@/server/orders'
import { getSlipSettings } from '@/server/settings'
import { createClient } from '@/server/supabase'
import { SlipView } from './slip-view'

export const metadata: Metadata = { title: 'Slip · Umiya Stitch Studio' }

type Props = PageProps<'/orders/[orderId]/slip'>

/** An order as a paper slip (A5), to print or to share as a picture. Both are switched on in Settings. */
export default function SlipPage({ params }: Props) {
  return (
    <Suspense fallback={<SlipSkeleton />}>
      <Slip params={params} />
    </Suspense>
  )
}

async function Slip({ params }: Pick<Props, 'params'>) {
  const { orderId } = await params
  const db = await createClient()
  const [order, shop] = await Promise.all([getOrder(db, orderId), getSlipSettings(db)])
  if (!order) notFound()

  return (
    <>
      <PageHeader title={`Slip #${order.slipNo}`} backHref={`/orders/${order.orderId}`} className="print:hidden" />
      <main className="grid gap-4 px-4 py-4 print:p-0">
        {shop.printEnabled || shop.shareEnabled ? (
          <SlipView order={order} shop={shop} />
        ) : (
          <p className="rounded-xl border border-dashed px-4 py-4 text-center text-muted-foreground">
            Print and Share are off. Turn them on in{' '}
            <Link href="/settings" className="font-medium text-primary">
              Settings
            </Link>
            .
          </p>
        )}
      </main>
    </>
  )
}

function SlipSkeleton() {
  return (
    <div aria-hidden className="grid gap-4">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-3 px-4">
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-[28rem] w-full rounded-xl" />
      </div>
    </div>
  )
}
