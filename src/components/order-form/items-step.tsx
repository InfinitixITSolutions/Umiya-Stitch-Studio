'use client'

import { PlusIcon, Trash2Icon } from 'lucide-react'
import type { Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { Button } from '@/components/ui/button'
import type { GarmentDef } from '@/lib/measurement-values'
import { itemDisplayName, type DraftItem, type FormErrors } from '@/lib/order-draft'
import type { PricingMode } from '@/lib/order-schema'
import { cn } from '@/lib/utils'
import { NoteField, OtherNameField, QtyStepper, RateField, RateTotal } from './item-fields'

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
        <OtherNameField formId={formId} item={item} autoFocus={autoFocusName} error={nameError} onChange={onChange} />
      )}

      <div className="flex items-start gap-3">
        <QtyStepper id={`${formId}-qty-${item.key}`} value={item.qty} onChange={(qty) => onChange({ qty })} />
        {showRate && <RateField formId={formId} item={item} error={rateError} onChange={onChange} />}
      </div>
      {showRate && <RateTotal item={item} />}

      <NoteField formId={formId} item={item} onChange={onChange} />
    </div>
  )
}
