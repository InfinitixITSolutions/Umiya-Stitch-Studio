'use client'

import { MinusIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState, type Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { MoneyInput } from '@/components/money-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/digits'
import type { GarmentDef } from '@/lib/measurement-values'
import { formatRupees } from '@/lib/money'
import { itemDisplayName, type DraftItem, type FormErrors } from '@/lib/order-draft'
import { MAX_ITEM_NOTE, MAX_QTY, type PricingMode } from '@/lib/order-schema'
import { cn } from '@/lib/utils'

export type OrderPerson = { id: string; name: string }

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  items: DraftItem[]
  /** With one total per order the items carry no rate: it is typed on the last step. */
  pricing: PricingMode
  people: OrderPerson[]
  personNames: Record<string, string>
  garments: GarmentDef[]
  /** Garments tapped now are added for this family member. */
  activePersonId: string
  /** Say whose each line is (there is more than one person on this mobile number). */
  showPeople: boolean
  errors: FormErrors
  /** An "Other" line just added: its name field takes the focus. */
  focusKey: string | null
  onActivePerson: (personId: string) => void
  onAdd: (garmentTypeId: string | null) => void
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
}

/** Step 1: who the order is for, and what is being made, how many and at what rate. */
export function ItemsStep({
  formId,
  headingRef,
  items,
  pricing,
  people,
  personNames,
  garments,
  activePersonId,
  showPeople,
  errors,
  focusKey,
  onActivePerson,
  onAdd,
  onChange,
  onRemove,
}: Props) {
  const countOf = (garmentTypeId: string) =>
    items
      .filter((item) => item.personId === activePersonId && item.garmentTypeId === garmentTypeId)
      .reduce((sum, item) => sum + item.qty, 0)

  return (
    <div className="grid gap-5">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Items
      </h2>

      <div role="group" aria-labelledby={`${formId}-for`} className="grid gap-2">
        <p id={`${formId}-for`} className="text-sm font-medium text-muted-foreground">
          Order for
        </p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.map((person) => (
            <ChoiceChip key={person.id} pressed={person.id === activePersonId} onClick={() => onActivePerson(person.id)}>
              {person.name}
            </ChoiceChip>
          ))}
        </div>
      </div>

      <div role="group" aria-labelledby={`${formId}-add`} className="grid gap-2">
        <p id={`${formId}-add`} className="text-sm font-medium text-muted-foreground">
          {people.length > 1 ? `Add for ${personNames[activePersonId] ?? ''}` : 'Add garment'}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {garments.map((garment) => {
            const count = countOf(garment.id)
            return (
              <button
                key={garment.id}
                type="button"
                onClick={() => onAdd(garment.id)}
                className={cn(
                  'relative flex h-16 items-center justify-center rounded-xl border px-2 text-center text-base leading-tight font-semibold transition-colors active:bg-muted',
                  count > 0 ? 'border-primary/40 bg-primary/5' : 'bg-card',
                )}
              >
                {garment.name}
                {count > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground tabular-nums"
                  >
                    ×{count}
                  </span>
                )}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => onAdd(null)}
            className="flex h-16 items-center justify-center gap-1 rounded-xl border border-dashed px-2 text-base font-semibold text-muted-foreground active:bg-muted"
          >
            <PlusIcon aria-hidden className="size-4" />
            Other
          </button>
        </div>
        {errors.items && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {errors.items}
          </p>
        )}
      </div>

      {items.length > 0 && (
        <ul aria-label="Items" className="grid gap-3">
          {items.map((item, index) => (
            <li key={item.key}>
              <ItemLine
                formId={formId}
                item={item}
                showRate={pricing === 'item'}
                name={itemDisplayName(item, garments)}
                personName={showPeople ? (personNames[item.personId] ?? null) : null}
                nameError={errors[`items.${index}.itemName`]}
                rateError={errors[`items.${index}.ratePaise`]}
                autoFocusName={item.key === focusKey}
                onChange={(patch) => onChange(item.key, patch)}
                onRemove={() => onRemove(item.key)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ItemLine({
  formId,
  item,
  showRate,
  name,
  personName,
  nameError,
  rateError,
  autoFocusName,
  onChange,
  onRemove,
}: {
  formId: string
  item: DraftItem
  showRate: boolean
  name: string
  personName: string | null
  nameError?: string
  rateError?: string
  autoFocusName: boolean
  onChange: (patch: Partial<DraftItem>) => void
  onRemove: () => void
}) {
  const title = personName ? `${name} for ${personName}` : name
  const nameId = `${formId}-name-${item.key}`

  return (
    <div role="group" aria-label={title} className="grid gap-3 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate pl-1 text-base font-semibold">
          {name}
          {personName && <span className="font-normal text-muted-foreground">{` · ${personName}`}</span>}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${title}`}
          onClick={onRemove}
          className="-my-1 size-11 text-muted-foreground"
        >
          <Trash2Icon aria-hidden />
        </Button>
      </div>

      {item.garmentTypeId === null && (
        <div className="grid gap-1.5">
          <Label htmlFor={nameId} className="text-base">
            Item name
          </Label>
          <Input
            id={nameId}
            autoFocus={autoFocusName}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="next"
            maxLength={80}
            placeholder="e.g. Alteration, Fabric"
            value={item.itemName}
            onChange={(event) => onChange({ itemName: event.target.value })}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${nameId}-error` : undefined}
            className="text-lg"
          />
          {nameError && (
            <p id={`${nameId}-error`} className="text-sm font-medium text-destructive">
              {nameError}
            </p>
          )}
        </div>
      )}

      <div className="flex items-start gap-3">
        <QtyStepper id={`${formId}-qty-${item.key}`} value={item.qty} onChange={(qty) => onChange({ qty })} />
        {showRate && (
          <MoneyInput
            id={`${formId}-rate-${item.key}`}
            label="Rate (optional)"
            enterKeyHint="done"
            className="min-w-0 flex-1"
            valuePaise={item.ratePaise}
            onChange={(ratePaise) => onChange({ ratePaise })}
            error={rateError}
          />
        )}
      </div>

      {showRate && item.qty > 1 && item.ratePaise !== null && (
        <p className="px-1 text-sm text-muted-foreground tabular-nums">
          {`${item.qty} × ${formatRupees(item.ratePaise)} = ${formatRupees(item.qty * item.ratePaise)}`}
        </p>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={`${formId}-note-${item.key}`} className="text-base">
          Note (optional)
        </Label>
        <Input
          id={`${formId}-note-${item.key}`}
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
    </div>
  )
}

/** − 1 + : tap to change by one, or type a number (for a dozen uniforms). */
function QtyStepper({ id, value, onChange }: { id: string; value: number; onChange: (qty: number) => void }) {
  const [text, setText] = useState(String(value))
  const [shown, setShown] = useState(value)

  // The quantity changed from outside (a tap on − or +, or the garment tapped again).
  if (value !== shown) {
    setShown(value)
    setText(String(value))
  }

  const stepBy = (by: number) => onChange(Math.min(MAX_QTY, Math.max(1, value + by)))
  const buttonClass =
    'flex size-11 shrink-0 items-center justify-center text-foreground active:bg-muted disabled:text-muted-foreground/40'

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-base">
        Quantity
      </Label>
      <div className="flex h-12 items-center overflow-hidden rounded-xl border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <button type="button" aria-label="Decrease quantity" disabled={value <= 1} onClick={() => stepBy(-1)} className={buttonClass}>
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
            if (qty >= 1) onChange(qty)
          }}
          onBlur={() => setText(String(value))}
          className="h-full w-10 min-w-0 bg-transparent text-center text-lg font-semibold tabular-nums outline-none"
        />
        <button type="button" aria-label="Increase quantity" disabled={value >= MAX_QTY} onClick={() => stepBy(1)} className={buttonClass}>
          <PlusIcon aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
