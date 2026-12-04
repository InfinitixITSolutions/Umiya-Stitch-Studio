import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PageHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { getSettingsGarment } from '@/server/settings'
import { createClient } from '@/server/supabase'
import { ArchivedFields } from './archived-fields'
import { FieldList } from './field-list'
import { ArchivedNotice, GarmentMenu } from './garment-menu'

export const metadata: Metadata = { title: 'Garment · Umiya Stitch Studio' }

type Props = PageProps<'/settings/garments/[garmentId]'>

/** One garment in Settings: its measurement fields (add, edit, order, archive), rename and archive. */
export default function GarmentSettingsPage({ params }: Props) {
  return (
    <Suspense fallback={<GarmentSkeleton />}>
      <GarmentSettings params={params} />
    </Suspense>
  )
}

async function GarmentSettings({ params }: Pick<Props, 'params'>) {
  const { garmentId } = await params
  const db = await createClient()
  const garment = await getSettingsGarment(db, garmentId)
  if (!garment) notFound()

  return (
    <>
      <PageHeader
        title={garment.name}
        subtitle="Measurements"
        backHref="/settings"
        action={<GarmentMenu garmentId={garment.id} name={garment.name} archived={garment.archived} />}
      />
      <main className="grid gap-5 px-4 py-4">
        {garment.archived && <ArchivedNotice garmentId={garment.id} name={garment.name} />}
        <FieldList garmentId={garment.id} fields={garment.fields} />
        {garment.archivedFields.length > 0 && <ArchivedFields fields={garment.archivedFields} />}
      </main>
    </>
  )
}

function GarmentSkeleton() {
  return (
    <div aria-hidden className="grid gap-5">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid gap-2 px-4">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    </div>
  )
}
