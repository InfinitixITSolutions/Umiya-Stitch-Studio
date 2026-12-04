'use client'

import { ChevronDownIcon } from 'lucide-react'
import type { Ref } from 'react'
import { MeasureFields } from '@/components/garment-measure-form'
import { cardChanged, type MeasureGroup } from '@/lib/order-draft'
import { cn } from '@/lib/utils'

/** Inputs of a card get the id `${measureCardPrefix(...)}-${field id}`. */
export function measureCardPrefix(formId: string, key: string): string {
  return `${formId}-m-${key}`
}

export type MeasureCard = {
  group: MeasureGroup
  /** What the fields show now. */
  texts: Record<string, string>
  /** What they started from (the person's current measurements, or the order's own when editing). */
  start: Record<string, string>
  open: boolean
}

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  cards: MeasureCard[]
  personNames: Record<string, string>
  showPeople: boolean
  /** Show the shop-notation message under numbers that cannot be read. */
  showInvalid: boolean
  /** Messages from the server, by field id. */
  fieldErrors: Record<string, string>
  onToggle: (key: string, open: boolean) => void
  onChange: (key: string, fieldId: string, text: string) => void
}

/** Step 2: measurements for each garment, starting from last time's. */
export function MeasureStep({ formId, headingRef, cards, personNames, showPeople, showInvalid, fieldErrors, onToggle, onChange }: Props) {
  return (
    <div className="grid gap-3">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Measurements
      </h2>
      <p className="text-sm text-muted-foreground">Check each garment. Changed measurements are kept as the customer&apos;s new ones.</p>
      {cards.map((card) => (
        <Card
          key={card.group.key}
          card={card}
          idPrefix={measureCardPrefix(formId, card.group.key)}
          personName={showPeople ? (personNames[card.group.personId] ?? null) : null}
          showInvalid={showInvalid}
          fieldErrors={fieldErrors}
          onToggle={() => onToggle(card.group.key, card.open)}
          onChange={(fieldId, text) => onChange(card.group.key, fieldId, text)}
        />
      ))}
    </div>
  )
}

function cardStatus(changed: boolean, hadValues: boolean, filled: boolean) {
  if (hadValues && !changed) return { text: 'Same as last time ✓', tone: 'text-green-700' }
  if (hadValues) return { text: 'Changed · saved as new measurements', tone: 'text-amber-700' }
  if (filled) return { text: 'New measurements', tone: 'text-sky-700' }
  return { text: 'Not measured yet', tone: 'text-muted-foreground' }
}

function Card({
  card,
  idPrefix,
  personName,
  showInvalid,
  fieldErrors,
  onToggle,
  onChange,
}: {
  card: MeasureCard
  idPrefix: string
  personName: string | null
  showInvalid: boolean
  fieldErrors: Record<string, string>
  onToggle: () => void
  onChange: (fieldId: string, text: string) => void
}) {
  const { group, texts, start, open } = card
  const fields = group.garment.fields
  const filledFields = fields.filter((field) => (texts[field.id] ?? '').trim() !== '')
  const status = cardStatus(
    cardChanged(fields, texts, start),
    Object.values(start).some((text) => text !== ''),
    filledFields.length > 0,
  )
  const summary = filledFields.map((field) => `${field.label} ${texts[field.id].trim()}`).join(' · ')
  const title = personName ? `${group.garment.name} for ${personName}` : group.garment.name
  const bodyId = `${idPrefix}-body`

  return (
    <section aria-label={title} className="overflow-hidden rounded-xl border bg-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {group.garment.name}
            {group.qty > 1 && <span className="tabular-nums">{` ×${group.qty}`}</span>}
            {personName && <span className="font-normal text-muted-foreground">{` · ${personName}`}</span>}
          </p>
          <p className={cn('text-sm font-medium', status.tone)}>{status.text}</p>
          {!open && summary && <p className="line-clamp-2 text-sm text-muted-foreground">{summary}</p>}
        </div>
        <ChevronDownIcon aria-hidden className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={bodyId} className="border-t px-4 py-4">
          <MeasureFields
            fields={fields}
            texts={texts}
            onChange={onChange}
            showInvalid={showInvalid}
            fieldErrors={fieldErrors}
            idPrefix={idPrefix}
          />
        </div>
      )}
    </section>
  )
}
