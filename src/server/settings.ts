import 'server-only'
import type { FieldType } from '@/lib/measurement-values'
import { isUuid } from '@/server/customers'
import type { DB } from '@/server/supabase'

type BackupRun = { ran_at: string; ok: boolean }

export type ShopSettings = {
  name: string
  address: string
  phone: string
  printEnabled: boolean
  shareEnabled: boolean
  /** The slip number the next order gets. */
  nextSlipNo: number
  /** The latest backup run, and the latest one that worked (they differ after a failure). */
  lastBackup: BackupRun | null
  lastGoodBackup: BackupRun | null
}

/** Everything the Settings page shows besides the garments. */
export async function getShopSettings(db: DB): Promise<ShopSettings> {
  const [shop, slip, last, lastGood] = await Promise.all([
    db.from('shop_settings').select('name, address, phone, print_enabled, share_enabled').eq('id', 1).single(),
    db.rpc('next_slip_no'),
    db.from('backup_runs').select('ran_at, ok').order('ran_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('backup_runs').select('ran_at, ok').eq('ok', true).order('ran_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (shop.error) throw new Error(`Could not load the shop settings: ${shop.error.message}`)
  if (slip.error) throw new Error(`Could not read the next slip number: ${slip.error.message}`)
  if (last.error || lastGood.error) throw new Error(`Could not load backups: ${(last.error ?? lastGood.error)?.message}`)

  return {
    name: shop.data.name,
    address: shop.data.address,
    phone: shop.data.phone,
    printEnabled: shop.data.print_enabled,
    shareEnabled: shop.data.share_enabled,
    nextSlipNo: slip.data,
    lastBackup: last.data,
    lastGoodBackup: lastGood.data,
  }
}

export type SettingsGarment = { id: string; name: string; archived: boolean; fieldCount: number }

/** Every garment, archived ones too, in the shop's order, with how many fields each has in use. */
export async function listSettingsGarments(db: DB): Promise<SettingsGarment[]> {
  const { data, error } = await db
    .from('garment_types')
    .select('id, name, archived_at, measurement_fields(id, archived_at)')
    .order('sort_order')
    .order('name')
  if (error) throw new Error(`Could not load garments: ${error.message}`)

  return data.map((garment) => ({
    id: garment.id,
    name: garment.name,
    archived: garment.archived_at !== null,
    fieldCount: garment.measurement_fields.filter((field) => field.archived_at === null).length,
  }))
}

export type SettingsField = {
  id: string
  label: string
  type: FieldType
  choices: string[]
  archived: boolean
  /** Saved measurements have a value for it, so its type cannot change. */
  inUse: boolean
}

export type SettingsGarmentDetail = {
  id: string
  name: string
  archived: boolean
  /** Fields in use, in the shop's order. */
  fields: SettingsField[]
  archivedFields: SettingsField[]
}

/** One garment with all its fields, for its settings page; null when there is no such garment. */
export async function getSettingsGarment(db: DB, garmentId: string): Promise<SettingsGarmentDetail | null> {
  if (!isUuid(garmentId)) return null
  const [garment, inUse] = await Promise.all([
    db
      .from('garment_types')
      .select('id, name, archived_at, measurement_fields(id, label, field_type, choices, sort_order, archived_at)')
      .eq('id', garmentId)
      .maybeSingle(),
    db.rpc('fields_in_use', { p_garment_type_id: garmentId }),
  ])
  if (garment.error) throw new Error(`Could not load the garment: ${garment.error.message}`)
  if (inUse.error) throw new Error(`Could not check which fields are in use: ${inUse.error.message}`)
  if (!garment.data) return null

  const used = new Set(inUse.data)
  const fields = garment.data.measurement_fields
    .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label))
    .map(
      (field): SettingsField => ({
        id: field.id,
        label: field.label,
        type: field.field_type,
        choices: field.choices ?? [],
        archived: field.archived_at !== null,
        inUse: used.has(field.id),
      }),
    )

  return {
    id: garment.data.id,
    name: garment.data.name,
    archived: garment.data.archived_at !== null,
    fields: fields.filter((field) => !field.archived),
    archivedFields: fields.filter((field) => field.archived),
  }
}
