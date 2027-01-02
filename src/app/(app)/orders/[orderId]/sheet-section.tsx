import { sheetParts, type SheetPerson, type ShownField } from '@/lib/measurement-sheet'

/** The measurements of a Simple order: everyone's whole sheet, once, in place of measurements on each piece. */
export function SheetSection({ sheet }: { sheet: SheetPerson[] }) {
  const measured = sheet
    .map((person) => ({ ...person, ...sheetParts(person.garments) }))
    .filter(({ blocks, singles }) => blocks.length + singles.length > 0)

  return (
    <section aria-label="Measurements" className="grid gap-2">
      <h2 className="px-1 text-base font-semibold">Measurements</h2>
      {measured.length === 0 && <p className="px-1 text-sm text-muted-foreground">No measurements on this order</p>}
      {measured.map((person) => (
        <div key={person.personId} role="group" aria-label={person.personName} className="grid gap-4 rounded-xl border bg-card px-4 py-3">
          {sheet.length > 1 && <p className="text-lg font-semibold wrap-anywhere">{person.personName}</p>}
          {person.blocks.map((block) => (
            <div key={block.id} className="grid gap-2">
              <h3 className="font-semibold">{block.title}</h3>
              <Fields fields={block.fields} />
            </div>
          ))}
          {person.singles.length > 0 && <Fields fields={person.singles} />}
        </div>
      ))}
    </section>
  )
}

function Fields({ fields }: { fields: ShownField[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
      {fields.map((field) => (
        <div key={field.id} className="min-w-0">
          <dt className="text-sm wrap-anywhere text-muted-foreground">{field.label}</dt>
          <dd className="text-xl font-semibold wrap-anywhere tabular-nums">{field.shown}</dd>
        </div>
      ))}
    </dl>
  )
}
