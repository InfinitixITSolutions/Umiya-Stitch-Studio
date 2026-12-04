'use client'

import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { MoveButtons } from '@/components/move-buttons'
import { useOnHide } from '@/hooks/use-on-hide'
import { useReorder } from '@/hooks/use-reorder'
import { describeField } from '@/lib/settings-schema'
import type { SettingsField } from '@/server/settings'
import { reorderFieldsAction } from '../../actions'
import { FieldSheet } from './field-sheet'

/**
 * A garment's measurement fields in the order measuring shows them: tap one to edit it,
 * ↑ ↓ to move it, and "Add field" below.
 */
export function FieldList({ garmentId, fields }: { garmentId: string; fields: SettingsField[] }) {
  const { order, move } = useReorder(fields, (ids) => reorderFieldsAction(garmentId, ids))
  const [open, setOpen] = useState(false)
  // Which field the sheet edits (null: a new one). It stays set while the sheet slides away.
  const [editing, setEditing] = useState<SettingsField | null>(null)
  const [opening, setOpening] = useState(0)
  useOnHide(() => setOpen(false))

  function openSheet(field: SettingsField | null) {
    setEditing(field)
    setOpening((count) => count + 1)
    setOpen(true)
  }

  return (
    <section aria-label="Fields" className="grid gap-2">
      <h2 className="flex items-baseline justify-between px-1 text-base font-semibold">
        Fields
        {order.length > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{order.length}</span>}
      </h2>
      {order.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-4 text-center text-muted-foreground">
          No fields yet. Add the measurements you take for this garment.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {order.map((field, index) => (
            <li key={field.id} className="flex items-center pr-1">
              <button
                type="button"
                onClick={() => openSheet(field)}
                className="flex min-w-0 flex-1 flex-col items-start py-2.5 pl-4 text-left active:bg-muted"
              >
                <span className="line-clamp-1 text-lg font-semibold break-all">{field.label}</span>
                <span className="line-clamp-1 text-sm break-all text-muted-foreground">{describeField(field.type, field.choices)}</span>
              </button>
              <MoveButtons name={field.label} index={index} count={order.length} onMove={(delta) => move(index, delta)} />
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => openSheet(null)}
        className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/50 font-medium text-primary active:bg-primary/10"
      >
        <PlusIcon aria-hidden className="size-5" />
        Add field
      </button>
      <FieldSheet key={opening} open={open} onOpenChange={setOpen} garmentId={garmentId} field={editing} />
    </section>
  )
}
