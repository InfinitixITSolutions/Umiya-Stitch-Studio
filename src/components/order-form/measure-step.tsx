'use client'

import { GarmentMeasureForm } from '@/components/garment-measure-form'
import type { GarmentDef, MeasureValues } from '@/lib/garments'
import { cn } from '@/lib/utils'

export type MeasureCard = {
  key: string
  personName: string
  garment: GarmentDef
  values: Record<string, unknown>
  previous: Record<string, unknown> | null
}

/** Order-independent comparison of two value maps. */
export function sameValues(a: Record<string, unknown> | null, b: Record<string, unknown> | null) {
  const norm = (v: Record<string, unknown> | null) =>
    JSON.stringify(Object.entries(v ?? {}).sort(([x], [y]) => x.localeCompare(y)))
  return norm(a) === norm(b)
}

type Props = {
  cards: MeasureCard[]
  invalidKeys: Set<string>
  onChange: (key: string, values: MeasureValues, valid: boolean) => void
}

export function MeasureStep({ cards, invalidKeys, onChange }: Props) {
  if (cards.length === 0)
    return <p className="rounded-xl border border-dashed p-4 text-center text-muted-foreground">No measurements needed for this order.</p>

  return (
    <div className="space-y-3">
      {cards.map((card) => {
        const same = card.previous !== null && sameValues(card.values, card.previous)
        const badge = card.previous === null ? 'New measurements' : same ? 'Same as last time ✓' : 'Changed'
        return (
          <details key={card.key} open={!same} className="group rounded-xl border bg-background">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
              <span className="text-lg font-semibold">{`${card.garment.name} · ${card.personName}`}</span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap',
                  invalidKeys.has(card.key)
                    ? 'bg-red-100 text-red-800'
                    : same
                      ? 'bg-green-100 text-green-800'
                      : 'bg-slate-100 text-slate-800',
                )}
              >
                {invalidKeys.has(card.key) ? 'Check values' : badge}
              </span>
            </summary>
            <div className="border-t px-4 py-4">
              <GarmentMeasureForm
                fields={card.garment.fields}
                initial={card.values}
                onChange={(values, valid) => onChange(card.key, values, valid)}
              />
            </div>
          </details>
        )
      })}
    </div>
  )
}
