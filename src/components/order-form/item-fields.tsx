'use client'

import { MinusIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { MoneyInput } from '@/components/money-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/digits'
import { formatRupees } from '@/lib/money'
import type { DraftItem } from '@/lib/order-draft'
import { MAX_ITEM_NOTE, MAX_QTY } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

/* The inputs of one line on an order, the same in both flows. */

type FieldProps = { formId: string; item: DraftItem; onChange: (patch: Partial<DraftItem>) => void }

/** What an "Other" line is called. */
export function OtherNameField({ formId, item, autoFocus, error, onChange }: FieldProps & { autoFocus: boolean; error?: string }) {
  const id = `${formId}-name-${item.key}`
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-base">
        Item name
      </Label>
      <Input
        id={id}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="next"
        maxLength={80}
        placeholder="e.g. Alteration, Fabric"
        value={item.itemName}
        onChange={(event) => onChange({ itemName: event.target.value })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="text-lg"
      />
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function RateField({ formId, item, error, onChange }: FieldProps & { error?: string }) {
  return (
    <MoneyInput
      id={`${formId}-rate-${item.key}`}
      label="Rate (optional)"
      enterKeyHint="done"
      className="min-w-0 flex-1"
      valuePaise={item.ratePaise}
      onChange={(ratePaise) => onChange({ ratePaise })}
      error={error}
    />
  )
}

/** "2 × ₹800 = ₹1,600", once there is something to multiply. */
export function RateTotal({ item }: { item: DraftItem }) {
  if (item.qty < 2 || item.ratePaise === null) return null
  return (
    <p className="px-1 text-sm text-muted-foreground tabular-nums">
      {`${item.qty} × ${formatRupees(item.ratePaise)} = ${formatRupees(item.qty * item.ratePaise)}`}
    </p>
  )
}

export function NoteField({ formId, item, onChange }: FieldProps) {
  const id = `${formId}-note-${item.key}`
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-base">
        Note (optional)
      </Label>
      <Input
        id={id}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="done"
        maxLength={MAX_ITEM_NOTE}
        placeholder="e.g. collar tight, loose fit"
        value={item.notes}
        onChange={(event) => onChange({ notes: event.target.value })}
        className="text-lg"
      />
    </div>
  )
}

type QtyProps = { id: string; value: number; min?: number; hideLabel?: boolean; onChange: (qty: number) => void }

/** − 1 + : tap to change by one, or type a number (for a dozen uniforms). */
export function QtyStepper({ id, value, min = 1, hideLabel = false, onChange }: QtyProps) {
  // A 0 is the placeholder, not text: typing 2 in front of a real 0 would read 20.
  const textOf = (qty: number) => (qty === 0 ? '' : String(qty))
  const [text, setText] = useState(textOf(value))
  const [shown, setShown] = useState(value)

  // The quantity changed from outside (a tap on − or +, or the garment tapped again).
  if (value !== shown) {
    setShown(value)
    setText(textOf(value))
  }

  function leave() {
    // Where 0 is allowed, an emptied box means 0; elsewhere the quantity comes back.
    if (text === '' && min === 0 && value !== 0) onChange(0)
    else setText(textOf(value))
  }

  const stepBy = (by: number) => onChange(Math.min(MAX_QTY, Math.max(min, value + by)))
  const buttonClass =
    'flex size-11 shrink-0 items-center justify-center text-foreground active:bg-muted disabled:text-muted-foreground/40'

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className={cn('text-base', hideLabel && 'sr-only')}>
        Quantity
      </Label>
      <div className="flex h-12 items-center overflow-hidden rounded-xl border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <button type="button" aria-label="Decrease quantity" disabled={value <= min} onClick={() => stepBy(-1)} className={buttonClass}>
          <MinusIcon aria-hidden className="size-5" />
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(event) => {
            const digits = toAsciiDigits(event.target.value).replace(/\D/g, '').slice(0, 2)
            setText(digits)
            const qty = Number(digits)
            if (digits !== '' && qty >= min) onChange(qty)
          }}
          onBlur={leave}
          placeholder={min === 0 ? '0' : undefined}
          className="h-full w-10 min-w-0 bg-transparent text-center text-lg font-semibold tabular-nums outline-none"
        />
        <button type="button" aria-label="Increase quantity" disabled={value >= MAX_QTY} onClick={() => stepBy(1)} className={buttonClass}>
          <PlusIcon aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
