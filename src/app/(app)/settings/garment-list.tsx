'use client'

import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { MoveButtons } from '@/components/move-buttons'
import { RestoreButton } from '@/components/restore-button'
import { TextFieldSheet } from '@/components/text-field-sheet'
import { useOnHide } from '@/hooks/use-on-hide'
import { useReorder } from '@/hooks/use-reorder'
import { fieldCountLabel } from '@/lib/settings-schema'
import type { SettingsGarment } from '@/server/settings'
import { addGarmentAction, reorderGarmentsAction, restoreGarmentAction } from './actions'

/**
 * The garments in use, in the order measuring and booking show them: tap one for its fields,
 * ↑ ↓ to move it. Then "Add garment", and the archived ones, which can be restored.
 */
export function GarmentList({ garments }: { garments: SettingsGarment[] }) {
  const router = useRouter()
  const { order, move } = useReorder(
    garments.filter((garment) => !garment.archived),
    reorderGarmentsAction,
  )
  const archived = garments.filter((garment) => garment.archived)
  const [adding, setAdding] = useState(false)
  const [opening, setOpening] = useState(0)
  useOnHide(() => setAdding(false))

  async function add(name: string): Promise<string | null> {
    const result = await addGarmentAction(name)
    if (!result.ok) return result.fieldErrors?.name ?? result.error
    toast.success(`${name.trim()} added. Now add its measurements.`)
    router.push(`/settings/garments/${result.data.garmentId}`)
    return null
  }

  return (
    <>
      {order.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-4 text-center text-muted-foreground">No garments in use</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {order.map((garment, index) => (
            <li key={garment.id} className="flex items-center pr-1">
              <Link
                href={`/settings/garments/${garment.id}`}
                className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-4 active:bg-muted"
              >
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-lg font-semibold break-all">{garment.name}</p>
                  <p className="text-sm text-muted-foreground">{fieldCountLabel(garment.fieldCount)}</p>
                </div>
                <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </Link>
              <MoveButtons name={garment.name} index={index} count={order.length} onMove={(delta) => move(index, delta)} />
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => {
          setOpening((count) => count + 1)
          setAdding(true)
        }}
        className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/50 font-medium text-primary active:bg-primary/10"
      >
        <PlusIcon aria-hidden className="size-5" />
        Add garment
      </button>

      {archived.length > 0 && (
        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
            <span className="flex-1">Archived garments</span>
            <span className="text-sm text-muted-foreground tabular-nums">{archived.length}</span>
            <ChevronDownIcon aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <p className="px-4 pb-2 text-sm text-muted-foreground">Not shown when measuring or booking.</p>
          <ul className="divide-y border-t">
            {archived.map((garment) => (
              <li key={garment.id} className="flex items-center gap-2 py-2 pr-2 pl-4">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 font-medium break-all">{garment.name}</p>
                  <p className="text-sm text-muted-foreground">{fieldCountLabel(garment.fieldCount)}</p>
                </div>
                <RestoreButton name={garment.name} onRestore={() => restoreGarmentAction(garment.id)} />
              </li>
            ))}
          </ul>
        </details>
      )}

      <TextFieldSheet
        key={opening}
        open={adding}
        onOpenChange={setAdding}
        title="Add garment"
        description="Next you add the measurements you take for it."
        label="Name"
        submitLabel="Save garment"
        inputProps={{ autoCapitalize: 'words', maxLength: 40 }}
        onSave={add}
      />
    </>
  )
}
