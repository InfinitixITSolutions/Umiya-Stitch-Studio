/**
 * Measurement values as stored in measurement_sets."values" (keyed by field id),
 * as typed in the form, and as shown on screen.
 *   number → { v: 39.5, loose: false }   shown "39½" (loose adds "+")
 *   text   → { t: "slim fit" }
 *   choice → { c: "Chinese" }
 */
import { formatMeasure, parseMeasure, type MeasureValue } from './measure'

export type FieldType = 'number' | 'text' | 'choice'
export type FieldDef = { id: string; label: string; type: FieldType; choices: string[] | null }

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

/** "39½+", "slim fit", "Chinese", or null when there is no usable value. */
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

/** "Chest 33½ · Seat 33½ · Collar type Chinese": filled fields in field order. */
export function summarizeValues(fields: FieldDef[], values: StoredValues): string {
  return fields
    .flatMap((field) => {
      const shown = displayValue(field.type, values[field.id])
      return shown ? [`${field.label} ${shown}`] : []
    })
    .join(' · ')
}
