import { Suspense } from 'react'
import { DueList, DueListSkeleton } from '@/components/due-list'
import { BrandHeader } from '@/components/page-header'
import { SearchBox } from '@/components/search-box'

/** Home: find a customer, and see what is due for delivery. */
export default function Home() {
  return (
    <>
      <BrandHeader />
      <main className="flex flex-col gap-6 px-4 pb-24">
        <SearchBox autoFocus />
        {/* The list reads the database as the signed-in user, so it streams in after the page shell. */}
        <Suspense fallback={<DueListSkeleton />}>
          <DueList />
        </Suspense>
      </main>
    </>
  )
}
