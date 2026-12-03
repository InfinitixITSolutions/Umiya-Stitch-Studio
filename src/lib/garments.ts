import { formatMeasure, parseMeasure, type MeasureValue } from '@/lib/measure'

export type FieldType = 'number' | 'text' | 'choice'
export type FieldDef = { id: string; label: string; type: FieldType; choices: string[] | null }
export type GarmentDef = { id: string; name: string; fields: FieldDef[] }

/** Stored JSON per field: number {v,loose}, text {t}, choice {c}. */
export type StoredValue = MeasureValue | { t: string } | { c: string }
export type MeasureValues = Record<string, StoredValue>

/** Stored value -> what the field shows. */
export function toFieldText(field: FieldDef, stored: unknown): string {
  if (!stored || typeof stored !== 'object') return ''
  const s = stored as Record<string, unknown>
  if (field.type === 'number' && typeof s.v === 'number') return formatMeasure({ v: s.v, loose: s.loose === true })
  if (field.type === 'text' && typeof s.t === 'string') return s.t
  if (field.type === 'choice' && typeof s.c === 'string') return s.c
  return ''
}

/** Field text -> stored value. Blank is null (not saved); bad numbers are invalid. */
export function fromFieldText(field: FieldDef, text: string): { ok: true; value: StoredValue | null } | { ok: false } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, value: null }
  if (field.type === 'number') {
    const m = parseMeasure(trimmed)
    return m ? { ok: true, value: m } : { ok: false }
  }
  return { ok: true, value: field.type === 'text' ? { t: trimmed } : { c: trimmed } }
}

