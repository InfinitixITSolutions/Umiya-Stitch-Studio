'use client'

import type { ReactNode, Ref } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { focusNextMeasureField, MeasureFields } from '@/components/garment-measure-form'
import { singleLabel, splitGarments } from '@/lib/measurement-sheet'
import type { MeasureGroup } from '@/lib/order-draft'
import type { OrderPerson } from './items-step'
import { measureCardPrefix } from './measure-step'

type Props = {
  formId: string
  headingRef: Ref<HTMLHeadingElement>
  people: OrderPerson[]
  activePersonId: string
  /** The garments of the person shown. */
  groups: MeasureGroup[]
  textsOf: (group: MeasureGroup) => Record<string, string>
  /** Show the shop-notation message under numbers that cannot be read. */
  showInvalid: boolean
  /** Messages from the server, by field id. */
  fieldErrors: Record<string, string>
  onActivePerson: (personId: string) => void
  onChange: (key: string, fieldId: string, text: string) => void
}

/** The Simple flow's first page: every measurement of one person, laid out like the paper book. */
export function SheetStep({
  formId,
  headingRef,
  people,
  activePersonId,
  groups,
  textsOf,
  showInvalid,
  fieldErrors,
  onActivePerson,
  onChange,
}: Props) {
  const { blocks, singles } = splitGarments(groups.map((group) => ({ group, fields: group.garment.fields })))

  const fieldsOf = (group: MeasureGroup, fields: MeasureGroup['garment']['fields']) => (
    <MeasureFields
      key={group.key}
      compact
      fields={fields}
      texts={textsOf(group)}
      onChange={(fieldId, text) => onChange(group.key, fieldId, text)}
      showInvalid={showInvalid}
      fieldErrors={fieldErrors}
      idPrefix={measureCardPrefix(formId, group.key)}
    />
  )

  return (
    <div className="grid gap-4" onKeyDown={focusNextMeasureField}>
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Measurements
      </h2>

      {people.length > 1 && (
        <div role="group" aria-label="Measurements for" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.map((person) => (
            <ChoiceChip key={person.id} pressed={person.id === activePersonId} onClick={() => onActivePerson(person.id)}>
              {person.name}
            </ChoiceChip>
          ))}
        </div>
      )}

      {blocks.map(({ group, fields }) => (
        <Block key={group.key} title={group.garment.name}>
          {fieldsOf(group, fields)}
        </Block>
      ))}
      {singles.length > 0 && (
        <Block title="Other garments">
          {singles.map(({ group, fields: [field] }) => fieldsOf(group, [{ ...field, label: singleLabel(group.garment.name, field.label) }]))}
        </Block>
      )}
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-2 rounded-xl border bg-card p-4">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children}
    </section>
  )
}
