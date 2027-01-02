'use client'

import { PlusIcon, Trash2Icon } from 'lucide-react'
import type { Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { Button } from '@/components/ui/button'
import type { GarmentDef } from '@/lib/measurement-values'
import { itemDisplayName, type DraftItem, type FormErrors } from '@/lib/order-draft'
import type { PricingMode } from '@/lib/order-schema'
import { NoteField, OtherNameField, QtyStepper, RateField, RateTotal } from './item-fields'
import type { OrderPerson } from './items-step'

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  items: DraftItem[]
  pricing: PricingMode
  people: OrderPerson[]
  personNames: Record<string, string>
  garments: GarmentDef[]
  activePersonId: string
  errors: FormErrors
  /** An "Other" line just added: its name field takes the focus. */
  focusKey: string | null
  onActivePerson: (personId: string) => void
  /** `key` is null while the garment is not on the order; a quantity of 0 takes it off. */
  onQty: (garmentTypeId: string, key: string | null, qty: number) => void
  onAddOther: () => void
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
}

/** The Simple flow's second page starts here: how many of each garment. Nothing is ordered until it is counted. */
export function QuantityList(props: Props) {
  const { formId, headingRef, items, people, personNames, garments, activePersonId, errors, onActivePerson, onQty, onAddOther, onRemove } = props
  const mine = items.filter((item) => item.personId === activePersonId)
  const others = items.filter((item) => item.personId !== activePersonId)
  const inUse = new Set(garments.map((garment) => garment.id))
  const titled = (name: string) => (people.length > 1 ? `${name} for ${personNames[activePersonId] ?? ''}` : name)

  const garmentRow = (rowKey: string, garmentTypeId: string, name: string, item: DraftItem | null) => (
    <li key={rowKey}>
      <div role="group" aria-label={titled(name)} className="grid gap-3 px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-base font-semibold wrap-anywhere">{name}</p>
          <QtyStepper
            id={`${formId}-qty-${rowKey}`}
            min={0}
            hideLabel
            value={item?.qty ?? 0}
            onChange={(qty) => onQty(garmentTypeId, item?.key ?? null, qty)}
          />
        </div>
        {item && <LineDetails {...props} item={item} />}
      </div>
    </li>
  )

  return (
    <div className="grid gap-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
        Quantity
      </h2>

      {people.length > 1 && (
        <div role="group" aria-label="Quantity for" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.map((person) => (
            <ChoiceChip key={person.id} pressed={person.id === activePersonId} onClick={() => onActivePerson(person.id)}>
              {person.name}
            </ChoiceChip>
          ))}
        </div>
      )}

      {errors.items && (
        <p id={`${formId}-items`} tabIndex={-1} role="alert" className="text-sm font-medium text-destructive">
          {errors.items}
        </p>
      )}

      <ul aria-label="Garments" className="divide-y rounded-xl border bg-card">
        {garments.flatMap((garment) => {
          const lines = mine.filter((item) => item.garmentTypeId === garment.id)
          // The first row keeps its key from 0 to 1, so a typed quantity keeps the focus.
          return [lines[0] ?? null, ...lines.slice(1)].map((item, index) => garmentRow(`${garment.id}-${index}`, garment.id, garment.name, item))
        })}
        {mine.map((item) => {
          const { garmentTypeId } = item
          // A garment archived since the order was booked still has its line.
          if (garmentTypeId !== null) return inUse.has(garmentTypeId) ? null : garmentRow(item.key, garmentTypeId, itemDisplayName(item, garments), item)
          const title = titled(itemDisplayName(item, garments))
          return (
            <li key={item.key}>
              <div role="group" aria-label={title} className="grid gap-3 px-4 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <OtherNameField
                      formId={formId}
                      item={item}
                      autoFocus={item.key === props.focusKey}
                      error={errors[`items.${items.indexOf(item)}.itemName`]}
                      onChange={(patch) => props.onChange(item.key, patch)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${title}`}
                    onClick={() => onRemove(item.key)}
                    className="-mt-2 size-11 text-muted-foreground"
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
                <QtyStepper id={`${formId}-qty-${item.key}`} value={item.qty} onChange={(qty) => props.onChange(item.key, { qty })} />
                <LineDetails {...props} item={item} />
              </div>
            </li>
          )
        })}
      </ul>

      <Button type="button" variant="outline" size="lg" onClick={onAddOther} className="border-dashed">
        <PlusIcon aria-hidden />
        Other item
      </Button>

      {others.length > 0 && (
        <div className="grid gap-1 px-1 text-sm text-muted-foreground">
          <p className="font-medium">Also on this order</p>
          <ul aria-label="Also on this order">
            {others.map((item) => (
              <li key={item.key}>{`${itemDisplayName(item, garments)} ×${item.qty} · ${personNames[item.personId] ?? ''}`}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The rate (when each item has one) and the note of a line on the order. */
function LineDetails({ formId, items, item, pricing, errors, onChange }: Props & { item: DraftItem }) {
  const change = (patch: Partial<DraftItem>) => onChange(item.key, patch)
  return (
    <div className="grid gap-3 pb-1">
      {pricing === 'item' && <RateField formId={formId} item={item} error={errors[`items.${items.indexOf(item)}.ratePaise`]} onChange={change} />}
      {pricing === 'item' && <RateTotal item={item} />}
      <NoteField formId={formId} item={item} onChange={change} />
    </div>
  )
}
