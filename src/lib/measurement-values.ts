/**
 * Measurement values as stored in measurement_sets."values" (keyed by field id),
 * as typed in the form, and as shown on screen.
 *   number → { v: 39.5, loose: false }   shown "39.5" (loose adds "+")
 *   text   → { t: "slim fit" }
 *   choice → { c: "Chinese" }
 */
import { formatMeasure, parseMeasure, type MeasureValue } from './measure'

export type FieldType = 'number' | 'text' | 'choice'
export type FieldDef = { id: string; label: string; type: FieldType; choices: string[] | null }
/** A garment in use, with its fields in the shop's order. */
export type GarmentDef = { id: string; name: string; fields: FieldDef[] }

export type StoredValue = { v: number; loose: boolean } | { t: string } | { c: string }
/** A set as read from the database: anything may be in there, so every value is checked before use. */
export type StoredValues = Record<string, unknown>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asMeasure(stored: unknown): MeasureValue | null {
  if (!isRecord(stored) || typeof stored.v !== 'number') return null
  return { v: stored.v, loose: stored.loose === true }
}

function asText(stored: unknown, key: 't' | 'c'): string | null {
  if (!isRecord(stored) || typeof stored[key] !== 'string') return null
  return stored[key].trim() || null
}

/** "39.5+", "slim fit", "Chinese", or null when there is no usable value. */
export function displayValue(type: FieldType, stored: unknown): string | null {
  if (type === 'number') {
    const measure = asMeasure(stored)
    return measure ? formatMeasure(measure) : null
  }
  return asText(stored, type === 'text' ? 't' : 'c')
}

/** The text a form field starts with. */
export function toFormText(type: FieldType, stored: unknown): string {
  return displayValue(type, stored) ?? ''
}

/** Reads a form field: a value to store, null for blank, or not ok when a number is not in shop notation. */
export function fromFormText(type: FieldType, text: string): { ok: true; value: StoredValue | null } | { ok: false } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, value: null }
  if (type === 'number') {
    const measure = parseMeasure(trimmed)
    return measure ? { ok: true, value: { v: measure.v, loose: measure.loose } } : { ok: false }
  }
  return { ok: true, value: type === 'text' ? { t: trimmed } : { c: trimmed } }
}

/** "Chest 33.5 · Seat 33.5 · Collar type Chinese": filled fields in field order. */
export function summarizeValues(fields: FieldDef[], values: StoredValues): string {
  return fields
    .flatMap((field) => {
      const shown = displayValue(field.type, values[field.id])
      return shown ? [`${field.label} ${shown}`] : []
    })
    .join(' · ')
}

/** The measurements frozen on an order item, with the labels they had when it was saved. */
export type SnapshotField = { id: string; label: string; type: FieldType; value: unknown }
export type Snapshot = { garment: string; fields: SnapshotField[] }

const FIELD_TYPES: readonly unknown[] = ['number', 'text', 'choice']

/** Reads order_items.measurements ({ garment, fields: [{ id, label, type, value }] }); null when it is not one. */
export function parseSnapshot(json: unknown): Snapshot | null {
  if (!isRecord(json) || typeof json.garment !== 'string' || !Array.isArray(json.fields)) return null
  const fields = json.fields.flatMap((field: unknown): SnapshotField[] =>
    isRecord(field) && typeof field.id === 'string' && typeof field.label === 'string' && FIELD_TYPES.includes(field.type)
      ? [{ id: field.id, label: field.label, type: field.type as FieldType, value: field.value }]
      : [],
  )
  return { garment: json.garment, fields }
}

/** A snapshot's values keyed by field id, the shape a measurement form starts from. */
export function snapshotValues(snapshot: Snapshot): StoredValues {
  return Object.fromEntries(snapshot.fields.map((field) => [field.id, field.value]))
}

/** "Chest 33.5 · Collar type Chinese", with the labels saved on the order. */
export function summarizeSnapshot(snapshot: Snapshot): string {
  return snapshot.fields
    .flatMap((field) => {
      const shown = displayValue(field.type, field.value)
      return shown ? [`${field.label} ${shown}`] : []
    })
    .join(' · ')
}
