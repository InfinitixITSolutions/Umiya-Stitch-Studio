'use client'

import { Minus, Plus, Trash2 } from 'lucide-react'
import { MoneyInput } from '@/components/money-input'
import type { GarmentDef } from '@/lib/garments'
import { formatRupees } from '@/lib/money'
import type { OrderItemInput } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

type Person = { id: string; name: string }

type Props = {
  people: Person[]
  garments: GarmentDef[]
  items: OrderItemInput[]
  personId: string
  onPersonChange: (personId: string) => void
  onAdd: (garmentTypeId: string | null) => void
  onChangeItem: (index: number, patch: Partial<OrderItemInput>) => void
  onRemove: (index: number) => void
}

export function ItemsStep({ people, garments, items, personId, onPersonChange, onAdd, onChangeItem, onRemove }: Props) {
  const personName = (id: string) => people.find((p) => p.id === id)?.name ?? ''
  const garmentName = (id: string | null) => garments.find((g) => g.id === id)?.name ?? 'Other'

  return (
    <div className="space-y-5">
      {people.length > 1 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">For</h2>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === personId}
                onClick={() => onPersonChange(p.id)}
                className={cn(
                  'h-11 shrink-0 rounded-full border px-4 text-base font-medium',
                  p.id === personId ? 'border-slate-800 bg-slate-800 text-white' : 'bg-background',
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Tap to add</h2>
        <div className="grid grid-cols-3 gap-2">
          {[...garments.map((g) => ({ id: g.id as string | null, name: g.name })), { id: null, name: 'Other' }].map((g) => (
            <button
              key={g.id ?? 'other'}
              type="button"
              aria-label={`Add ${g.name}`}
              onClick={() => onAdd(g.id)}
              className="flex h-16 flex-col items-center justify-center rounded-xl border bg-background text-base font-semibold active:scale-95 active:bg-muted"
            >
              <Plus className="size-4 text-primary" aria-hidden />
              {g.name}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {items.length ? `This order (${items.length})` : 'This order'}
        </h2>
        {items.length === 0 && (
          <p className="rounded-xl border border-dashed p-4 text-center text-muted-foreground">Tap a garment above to add it.</p>
        )}
        {items.map((item, index) => (
          <div key={index} className="space-y-3 rounded-xl border bg-background p-3">
            <div className="flex items-start justify-between gap-2">
              {item.garmentTypeId ? (
                <p className="text-lg font-semibold">{`${garmentName(item.garmentTypeId)} · ${personName(item.personId)}`}</p>
              ) : (
                <div className="flex-1 space-y-1">
                  <label htmlFor={`item-name-${index}`} className="text-sm text-muted-foreground">
                    {`Item name · ${personName(item.personId)}`}
                  </label>
                  <input
                    id={`item-name-${index}`}
                    value={item.itemName ?? ''}
                    placeholder="e.g. Alteration"
                    className="h-12 w-full rounded-lg border px-3 outline-none focus:ring-2 focus:ring-slate-700"
                    onChange={(e) => onChangeItem(index, { itemName: e.target.value })}
                  />
                </div>
              )}
              <button
                type="button"
                aria-label="Remove item"
                onClick={() => onRemove(index)}
                className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted"
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            </div>
            <div className="flex items-end gap-3">
              <div className="space-y-1.5">
                <p className="text-base font-medium">Qty</p>
                <div className="flex h-12 items-center rounded-lg border">
                  <button
                    type="button"
                    aria-label="Less"
                    disabled={item.qty <= 1}
                    onClick={() => onChangeItem(index, { qty: item.qty - 1 })}
                    className="flex h-full w-11 items-center justify-center disabled:opacity-30"
                  >
                    <Minus className="size-5" aria-hidden />
                  </button>
                  <span className="w-8 text-center text-lg font-semibold tabular-nums" aria-label="Quantity">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    aria-label="More"
                    onClick={() => onChangeItem(index, { qty: item.qty + 1 })}
                    className="flex h-full w-11 items-center justify-center"
                  >
                    <Plus className="size-5" aria-hidden />
                  </button>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <MoneyInput
                  label="Rate"
                  valuePaise={item.ratePaise || null}
                  onChange={(paise) => onChangeItem(index, { ratePaise: paise ?? 0 })}
                />
              </div>
            </div>
            {item.qty > 1 && item.ratePaise > 0 && (
              <p className="text-right text-sm text-muted-foreground">{`${item.qty} × ${formatRupees(item.ratePaise)} = ${formatRupees(item.qty * item.ratePaise)}`}</p>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
