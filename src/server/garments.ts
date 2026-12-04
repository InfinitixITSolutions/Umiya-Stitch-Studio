import 'server-only'
import type { FieldDef } from '@/lib/measurement-values'
import type { DB } from '@/server/supabase'

export type GarmentDef = { id: string; name: string; fields: FieldDef[] }

/** Garments in use, in the shop's order, each with its fields in order (archived ones left out). */
export async function listGarments(db: DB): Promise<GarmentDef[]> {
  const { data, error } = await db
    .from('garment_types')
    .select('id, name, sort_order, measurement_fields(id, label, field_type, choices, sort_order, archived_at)')
    .is('archived_at', null)
    .order('sort_order')
    .order('name')
  if (error) throw new Error(`Could not load garments: ${error.message}`)

  return data.map((garment) => ({
    id: garment.id,
    name: garment.name,
    fields: garment.measurement_fields
      .filter((field) => field.archived_at === null)
      .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label))
      .map((field) => ({ id: field.id, label: field.label, type: field.field_type, choices: field.choices })),
  }))
}
