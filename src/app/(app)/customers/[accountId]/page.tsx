import { PhoneIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { formatMobile } from '@/lib/mobile'
import { cn } from '@/lib/utils'
import { getCustomer } from '@/server/customers'
import { createClient } from '@/server/supabase'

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
      />
      <main className="grid gap-5 px-4 py-4">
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

        {customer.people.length > 1 && (
          <nav aria-label="Family" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {customer.people.map((person) => (
              <Link
                key={person.id}
                href={`/customers/${customer.accountId}?person=${person.id}`}
                replace
                aria-current={person.id === selected?.id ? 'page' : undefined}
                className={cn(
                  'flex h-11 shrink-0 items-center rounded-full border px-4 font-medium whitespace-nowrap',
                  person.id === selected?.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-background',
                )}
              >
                {person.name}
              </Link>
            ))}
          </nav>
        )}
      </main>
    </>
  )
}

function CustomerSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-3 px-4">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-11 w-full" />
      </div>
    </div>
  )
}
