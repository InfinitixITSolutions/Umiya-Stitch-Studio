'use client'

import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { TextFieldSheet } from '@/components/text-field-sheet'
import { Button } from '@/components/ui/button'
import { useOnHide } from '@/hooks/use-on-hide'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { MAX_TAILOR_NAME } from '@/lib/order-schema'
import type { Tailor } from '@/server/tailors'
import { addTailorAction, deleteTailorAction, renameTailorAction } from './actions'

/**
 * The shop's tailors, A to Z: rename or delete each, then "Add tailor". The order form offers them as chips.
 * A one-off name typed on an order is not added here.
 */
export function TailorList({ tailors }: { tailors: Tailor[] }) {
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<Tailor | null>(null)
  const [deleting, setDeleting] = useState<Tailor | null>(null)
  // A new key each time a name sheet opens, so it starts from the right name again.
  const [opening, setOpening] = useState(0)
  const [removing, startRemove] = useTransition()
  useOnHide(() => {
    setAdding(false)
    setRenaming(null)
    setDeleting(null)
  })

  async function add(name: string): Promise<string | null> {
    const result = await addTailorAction(name)
    if (!result.ok) return result.fieldErrors?.name ?? result.error
    toast.success(`${name.trim()} added`)
    return null
  }

  async function rename(name: string): Promise<string | null> {
    if (!renaming) return null
    const result = await renameTailorAction(renaming.id, name)
    if (!result.ok) return result.fieldErrors?.name ?? result.error
    toast.success(`Renamed to ${name.trim()}`)
    return null
  }

  function remove() {
    const tailor = deleting
    if (!tailor) return
    startRemove(async () => {
      const result = await deleteTailorAction(tailor.id).catch(() => null)
      setDeleting(null)
      if (result?.ok) toast.success(`${tailor.name} deleted`)
      else toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <>
      {tailors.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-4 text-center text-muted-foreground">No tailors yet</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {tailors.map((tailor) => (
            <li key={tailor.id} className="flex items-center gap-1 py-1 pr-1 pl-4">
              <p className="min-w-0 flex-1 text-lg font-semibold break-all">{tailor.name}</p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Rename ${tailor.name}`}
                className="size-11 text-muted-foreground"
                onClick={() => {
                  setOpening((count) => count + 1)
                  setRenaming(tailor)
                }}
              >
                <PencilIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete ${tailor.name}`}
                className="size-11 text-muted-foreground"
                onClick={() => setDeleting(tailor)}
              >
                <Trash2Icon aria-hidden />
              </Button>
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
        Add tailor
      </button>

      <TextFieldSheet
        key={`add-${opening}`}
        open={adding}
        onOpenChange={setAdding}
        title="Add tailor"
        description="Tailors in this list are offered as buttons when you book an order."
        label="Name"
        submitLabel="Save tailor"
        inputProps={{ autoCapitalize: 'words', maxLength: MAX_TAILOR_NAME }}
        onSave={add}
      />

      <TextFieldSheet
        key={`rename-${opening}`}
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
        title="Rename tailor"
        description="Orders already given to this tailor keep the name they were booked with."
        label="Name"
        initialValue={renaming?.name ?? ''}
        submitLabel="Save name"
        inputProps={{ autoCapitalize: 'words', maxLength: MAX_TAILOR_NAME }}
        onSave={rename}
      />

      <ConfirmSheet
        open={deleting !== null}
        onOpenChange={(open) => !open && !removing && setDeleting(null)}
        title={`Delete ${deleting?.name ?? ''}?`}
        message={`Orders already given to ${deleting?.name ?? 'them'} keep the name. They are no longer offered on new orders.`}
        confirmLabel="Delete tailor"
        cancelLabel="Keep tailor"
        destructive
        pending={removing}
        onConfirm={remove}
      />
    </>
  )
}
