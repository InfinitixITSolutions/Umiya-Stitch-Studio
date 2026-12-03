'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Archive, ArrowDown, ArrowUp, ChevronRight, RotateCcw } from 'lucide-react'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import type { ActionResult } from '@/lib/action-result'
import { saveOrToast } from '@/lib/save'
import { moveId, validateGarmentName, type GarmentSummary } from '@/lib/settings'

export type GarmentListProps = {
  garments: GarmentSummary[]
  onReorder: (ids: string[]) => Promise<ActionResult<null>>
  onAdd: (name: string) => Promise<ActionResult<{ id: string }>>
  onArchive: (id: string) => Promise<ActionResult<null>>
  onRestore: (id: string) => Promise<ActionResult<null>>
}

const iconButton =
  'flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted disabled:opacity-25'

/** Settings → Garments: reorder with arrows (no drag on phones), add, archive, restore. */
export function GarmentList({ garments, onReorder, onAdd, onArchive, onRestore }: GarmentListProps) {
  const active = garments.filter((g) => !g.archived)
  const archived = garments.filter((g) => g.archived)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState<GarmentSummary | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const add = async () => {
    const check = validateGarmentName(name, garments.map((g) => g.name))
    if (!check.ok) return setError(check.error)
    setPending(true)
    const result = await saveOrToast(() => onAdd(check.name))
    setPending(false)
    if (result.ok) {
      setName('')
      setAdding(false)
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Garments</h2>

      <ul className="divide-y overflow-hidden rounded-xl border bg-background">
        {active.map((g, i) => (
          <li key={g.id} className="flex items-center gap-1 pr-1">
            <Link href={`/settings/garments/${g.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 px-4 py-2 active:bg-muted">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">{g.name}</span>
                <span className="block text-sm text-muted-foreground">{`${g.fieldCount} ${g.fieldCount === 1 ? 'field' : 'fields'}`}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            <button type="button" aria-label={`Move ${g.name} up`} disabled={i === 0} className={iconButton}
              onClick={() => saveOrToast(() => onReorder(moveId(active.map((a) => a.id), g.id, 'up')))}>
              <ArrowUp className="size-5" aria-hidden />
            </button>
            <button type="button" aria-label={`Move ${g.name} down`} disabled={i === active.length - 1} className={iconButton}
              onClick={() => saveOrToast(() => onReorder(moveId(active.map((a) => a.id), g.id, 'down')))}>
              <ArrowDown className="size-5" aria-hidden />
            </button>
            <button type="button" aria-label={`Archive ${g.name}`} className={iconButton} onClick={() => setConfirm(g)}>
              <Archive className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      {adding ? (
        <form
          className="space-y-2 rounded-xl border bg-background p-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <label htmlFor="new-garment" className="text-base font-medium">Garment name</label>
          <input
            id="new-garment"
            autoFocus
            value={name}
            placeholder="e.g. Sherwani"
            aria-invalid={error ? true : undefined}
            className="h-12 w-full rounded-lg border px-3 outline-none focus:ring-2 focus:ring-slate-700 aria-invalid:border-destructive"
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-12 flex-1 text-base" onClick={() => { setAdding(false); setName(''); setError(null) }}>
              Cancel
            </Button>
            <SubmitButton pending={pending} className="flex-1">Add</SubmitButton>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" className="h-12 w-full border-dashed text-base" onClick={() => setAdding(true)}>
          + Add garment
        </Button>
      )}

      {archived.length > 0 && (
        <div className="space-y-2">
          <button type="button" className="h-11 text-base font-medium text-muted-foreground underline" onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
          </button>
          {showArchived && (
            <ul className="divide-y rounded-xl border border-dashed">
              {archived.map((g) => (
                <li key={g.id} className="flex min-h-14 items-center justify-between px-4">
                  <span className="text-base text-muted-foreground">{g.name}</span>
                  <Button type="button" variant="outline" className="h-11" aria-label={`Restore ${g.name}`}
                    onClick={() => saveOrToast(() => onRestore(g.id))}>
                    <RotateCcw className="size-4" aria-hidden /> Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmSheet
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm ? `Archive ${confirm.name}?` : ''}
        message="It won't show on new orders. Old orders keep it. You can restore it later."
        confirmLabel="Archive"
        destructive
        onConfirm={() => confirm && void saveOrToast(() => onArchive(confirm.id))}
      />
    </section>
  )
}
