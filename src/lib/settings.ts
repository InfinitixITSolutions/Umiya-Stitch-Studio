import type { FieldDef, FieldType } from '@/lib/garments'

/** A garment row on the Settings list. */
export type GarmentSummary = { id: string; name: string; fieldCount: number; archived: boolean }

/** What the owner types when adding or editing a field. */
export type FieldDraft = { label: string; type: FieldType; choices: string[] | null }

/** Swap an id with its neighbour; first can't go up, last can't go down. */
export function moveId(ids: string[], id: string, dir: 'up' | 'down'): string[] {
  const i = ids.indexOf(id)
  const j = dir === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** `existing` includes archived names: a restored garment must not clash. `current` is the name being renamed. */
export function validateGarmentName(
  input: string,
  existing: string[],
  current?: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const name = input.trim()
  if (!name) return { ok: false, error: 'Enter a name' }
  const clash = existing.find((e) => same(e, name) && !(current && same(e, current)))
  return clash ? { ok: false, error: `${clash} already exists` } : { ok: true, name }
}

/** `existingLabels` are the garment's other fields (archived included). */
export function validateField(
  draft: FieldDraft,
  existingLabels: string[],
  garmentName: string,
): { ok: true; field: FieldDraft } | { ok: false; error: string } {
  const label = draft.label.trim()
  if (!label) return { ok: false, error: 'Enter a name for the field' }
  const clash = existingLabels.find((l) => same(l, label))
  if (clash) return { ok: false, error: `${clash} is already on ${garmentName}` }
  if (draft.type !== 'choice') return { ok: true, field: { label, type: draft.type, choices: null } }

  const choices: string[] = []
  for (const raw of draft.choices ?? []) {
    const c = raw.trim()
    if (c && !choices.some((x) => same(x, c))) choices.push(c)
  }
  if (choices.length === 0) return { ok: false, error: 'Add at least one option' }
  return { ok: true, field: { label, type: 'choice', choices } }
}

export const FIELD_TYPE_LABEL: Record<FieldType, string> = { number: 'Number', text: 'Text', choice: 'Choice' }

export function describeField(f: FieldDef): string {
  if (f.type !== 'choice') return FIELD_TYPE_LABEL[f.type]
  const n = f.choices?.length ?? 0
  return `Choice · ${n} ${n === 1 ? 'option' : 'options'}`
}
