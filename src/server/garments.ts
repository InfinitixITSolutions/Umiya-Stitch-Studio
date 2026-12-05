import 'server-only'
import type { FieldType, GarmentDef } from '@/lib/measurement-values'
import type { DB } from '@/server/db'

export type { GarmentDef }

/** Garments in use, in the shop's order, each with its fields in order (archived ones left out). */
export async function listGarments(db: DB): Promise<GarmentDef[]> {
  const [garments, fields] = await Promise.all([
    db.query<{ id: string; name: string }>(
      'select id, name from public.garment_types where archived_at is null order by sort_order, name',
    ),
    db.query<{ id: string; garment_type_id: string; label: string; field_type: FieldType; choices: string[] | null }>(
      `select f.id, f.garment_type_id, f.label, f.field_type, f.choices
         from public.measurement_fields f
         join public.garment_types g on g.id = f.garment_type_id and g.archived_at is null
        where f.archived_at is null
        order by f.sort_order, f.label`,
    ),
  ])

  return garments.map((garment) => ({
    id: garment.id,
    name: garment.name,
    fields: fields
      .filter((field) => field.garment_type_id === garment.id)
      .map((field) => ({ id: field.id, label: field.label, type: field.field_type, choices: field.choices })),
  }))
}
