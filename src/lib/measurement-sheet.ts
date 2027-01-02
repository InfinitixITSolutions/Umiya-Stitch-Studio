/**
 * The measurement sheet of a Simple order: every garment of a person on one page, as in the paper book.
 * A garment with several measurements is a block of its own; one with a single measurement is one box.
 */
import { displayValue, parseSnapshot, type Snapshot } from './measurement-values'

export type SheetGarment = Snapshot & { garmentTypeId: string }
/** One person's sheet as saved with the order, with the labels it had then. */
export type SheetPerson = { personId: string; personName: string; garments: SheetGarment[] }

export type ShownField = { id: string; label: string; shown: string }
export type SheetParts = { blocks: { id: string; title: string; fields: ShownField[] }[]; singles: ShownField[] }

export function splitGarments<T extends { fields: readonly unknown[] }>(garments: readonly T[]): { blocks: T[]; singles: T[] } {
  return {
    blocks: garments.filter((garment) => garment.fields.length > 1),
    singles: garments.filter((garment) => garment.fields.length === 1),
  }
}

/** "Kurta" for its length, "Kurta · Collar type" for anything else. */
export function singleLabel(garment: string, field: string): string {
  return field.trim().toLowerCase() === 'length' ? garment : `${garment} · ${field}`
}

/** The filled measurements as they are written: blocks first, then the single ones together. */
export function sheetParts(garments: readonly SheetGarment[]): SheetParts {
  const filled = garments.map((garment) => ({
    id: garment.garmentTypeId,
    title: garment.garment,
    fields: garment.fields.flatMap((field): ShownField[] => {
      const shown = displayValue(field.type, field.value)
      return shown ? [{ id: field.id, label: field.label, shown }] : []
    }),
  }))
  const { blocks, singles } = splitGarments(filled)
  return {
    blocks,
    singles: singles.map(({ id, title, fields: [field] }) => ({ id, label: singleLabel(title, field.label), shown: field.shown })),
  }
}

/** The sheet as a few lines of text: "Shirt: Length 29.5 · Chest 33.5", then "Kurta 39.5 · Koti 26". */
export function sheetLines(garments: readonly SheetGarment[]): string[] {
  const { blocks, singles } = sheetParts(garments)
  const inLine = (fields: ShownField[]) => fields.map((field) => `${field.label} ${field.shown}`).join(' · ')
  return [...blocks.map((block) => `${block.title}: ${inLine(block.fields)}`), ...(singles.length > 0 ? [inLine(singles)] : [])]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads orders.measurement_sheet; null means the order was made the detailed way. */
export function parseSheet(json: unknown, names: Record<string, string>): SheetPerson[] | null {
  if (!Array.isArray(json)) return null
  return json.flatMap((person: unknown): SheetPerson[] => {
    if (!isRecord(person) || typeof person.person_id !== 'string' || !Array.isArray(person.garments)) return []
    const garments = person.garments.flatMap((garment: unknown): SheetGarment[] => {
      const snapshot = parseSnapshot(garment)
      if (!snapshot || !isRecord(garment) || typeof garment.garment_type_id !== 'string') return []
      return [{ garmentTypeId: garment.garment_type_id, ...snapshot }]
    })
    return [{ personId: person.person_id, personName: names[person.person_id] ?? '', garments }]
  })
}
