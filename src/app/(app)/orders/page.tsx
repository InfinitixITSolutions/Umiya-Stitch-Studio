import type { Metadata } from 'next'
import { Suspense } from 'react'
import { OrderList, OrderListSkeleton } from '@/components/order-list'
import { BrandHeader } from '@/components/page-header'
import { parseOrderFilter, parseOrderLimit } from '@/lib/order-list'
import { getDb } from '@/server/db'
import { listOrders } from '@/server/orders'

export const metadata: Metadata = { title: 'Orders · Umiya Cutpiece' }

type Props = PageProps<'/orders'>

/** Every order, delivered and cancelled too, newest first: for when there is nothing to search for. */
export default function OrdersPage({ searchParams }: Props) {
  return (
    <>
      <BrandHeader />
      <main className="flex flex-col gap-4 px-4 pb-24">
        <h1 className="px-1 text-2xl font-semibold">Orders</h1>
        {/* The list reads the database as the signed-in user, so it streams in after the page shell. */}
        <Suspense fallback={<OrderListSkeleton />}>
          <Orders searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  )
}

async function Orders({ searchParams }: Pick<Props, 'searchParams'>) {
  const query = await searchParams
  const filter = parseOrderFilter(query.filter)
  const limit = parseOrderLimit(query.limit)

  const db = await getDb()
  const { orders, hasMore } = await listOrders(db, filter, limit)
  return <OrderList orders={orders} filter={filter} hasMore={hasMore} limit={limit} />
}
