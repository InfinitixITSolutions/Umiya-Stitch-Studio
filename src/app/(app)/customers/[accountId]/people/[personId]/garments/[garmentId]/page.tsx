import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { formatShortDate, shopDateOf, todayIso } from '@/lib/dates'
import { summarizeValues } from '@/lib/measurement-values'
import { getPerson, listMeasurementSets } from '@/server/customers'
import { listGarments } from '@/server/garments'
import { createClient } from '@/server/supabase'
import { MeasureEditor } from './measure-editor'

export const metadata: Metadata = { title: 'Measurements · Umiya Stitch Studio' }

type Props = PageProps<'/customers/[accountId]/people/[personId]/garments/[garmentId]'>

/** One person's measurements for one garment: edit the current set, see the earlier ones. */
export default function GarmentMeasurementsPage({ params }: Props) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <Editor params={params} />
    </Suspense>
  )
}

async function Editor({ params }: Pick<Props, 'params'>) {
  const { accountId, personId, garmentId } = await params
  const db = await createClient()
  const [person, garments] = await Promise.all([getPerson(db, accountId, personId), listGarments(db)])
  const garment = garments.find((candidate) => candidate.id === garmentId)
  if (!person || !garment) notFound()

  const [current, ...earlier] = await listMeasurementSets(db, personId, garmentId)
  const backHref = `/customers/${accountId}?person=${personId}`
  const today = todayIso()

  return (
    <>
      <PageHeader title={garment.name} subtitle={person.name} backHref={backHref} />
      {garment.fields.length === 0 ? (
        <p className="m-4 rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
          {garment.name} has no measurement fields yet. Add them in Settings.
        </p>
      ) : (
        // Keyed by the current set: after a save, the form starts from what was saved.
        <MeasureEditor
          key={current?.id ?? 'none'}
          accountId={accountId}
          personId={personId}
          garmentId={garmentId}
          fields={garment.fields}
          initial={current?.values ?? {}}
        >
          {earlier.length > 0 && (
            <section aria-label="History" className="grid gap-2 px-4 pb-6">
              <h2 className="px-1 text-base font-semibold">History</h2>
              <ul className="divide-y rounded-xl border bg-card">
                {earlier.map((set) => (
                  <li key={set.id} className="grid gap-0.5 px-4 py-3">
                    <p className="text-sm font-medium text-muted-foreground">
                      {formatShortDate(shopDateOf(set.takenAt), today)}
                      {set.orderId && ' · with an order'}
                    </p>
                    <p className="text-sm">{summarizeValues(garment.fields, set.values) || 'No values in use'}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </MeasureEditor>
      )}
    </>
  )
}

function EditorSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-5 px-4">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[4.75rem] w-full" />
        ))}
      </div>
    </div>
  )
}
