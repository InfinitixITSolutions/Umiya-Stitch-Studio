import 'server-only'
import { EXCEL_NOT_SAVED } from '@/lib/backup-status'
import type { FieldType } from '@/lib/measurement-values'
import type { OrderFlow, PricingMode } from '@/lib/order-schema'
import type { SlipPaper, SlipTextSize } from '@/lib/slip-paper'
import { isUuid } from '@/server/customers'
import type { DB } from '@/server/db'

/** excelSaved: whether this run put the Excel in Drive too. A run is ok with only the JSON, which a restore needs. */
type BackupRun = { ran_at: string; ok: boolean; excelSaved: boolean }
type BackupRow = { ran_at: string; ok: boolean; error: string | null }

const toBackupRun = ({ ran_at, ok, error }: BackupRow): BackupRun => ({ ran_at, ok, excelSaved: ok && !error?.startsWith(EXCEL_NOT_SAVED) })

/** The shop's heading on the slip, whether orders show Print and Share, and the paper it prints on. */
export type SlipSettings = {
  name: string
  address: string
  phone: string
  /** The logo as a data URL, or null. */
  logo: string | null
  printEnabled: boolean
  shareEnabled: boolean
  paper: SlipPaper
  /** For the thermal rolls; A5 has one size. */
  textSize: SlipTextSize
}

export async function getSlipSettings(db: DB): Promise<SlipSettings> {
  const [row] = await db.query<{
    name: string
    address: string
    phone: string
    logo: string | null
    print_enabled: boolean
    share_enabled: boolean
    slip_paper: SlipPaper
    slip_text_size: SlipTextSize
  }>(
    'select name, address, phone, logo, print_enabled, share_enabled, slip_paper, slip_text_size from public.shop_settings where id = 1',
  )
  if (!row) throw new Error('Could not load the shop settings: no settings row')
  return {
    name: row.name,
    address: row.address,
    phone: row.phone,
    logo: row.logo,
    printEnabled: row.print_enabled,
    shareEnabled: row.share_enabled,
    paper: row.slip_paper,
    textSize: row.slip_text_size,
  }
}

/** How new orders are priced: each item has a rate, or the whole order has one amount. */
export async function getPricingMode(db: DB): Promise<PricingMode> {
  const [row] = await db.query<{ pricing_mode: string }>('select pricing_mode from public.shop_settings where id = 1')
  return row?.pricing_mode === 'total' ? 'total' : 'item'
}

/** How new orders are typed. Saved orders keep the flow they were made in. */
export async function getOrderFlow(db: DB): Promise<OrderFlow> {
  const [row] = await db.query<{ order_flow: string }>('select order_flow from public.shop_settings where id = 1')
  return row?.order_flow === 'simple' ? 'simple' : 'detailed'
}

export type ShopSettings = SlipSettings & {
  pricing: PricingMode
  orderFlow: OrderFlow
  /** The slip number the next order gets. */
  nextSlipNo: number
  /** The latest backup run, and the latest one that worked (they differ after a failure). */
  lastBackup: BackupRun | null
  lastGoodBackup: BackupRun | null
}

/** Everything the Settings page shows besides the garments. */
export async function getShopSettings(db: DB): Promise<ShopSettings> {
  const [shop, pricing, orderFlow, slip, last, lastGood] = await Promise.all([
    getSlipSettings(db),
    getPricingMode(db),
    getOrderFlow(db),
    db.rpc<number>('next_slip_no'),
    db.query<BackupRow>('select ran_at, ok, error from public.backup_runs order by ran_at desc limit 1'),
    db.query<BackupRow>('select ran_at, ok, error from public.backup_runs where ok order by ran_at desc limit 1'),
  ])
  if (slip.error) throw new Error(`Could not read the next slip number: ${slip.error.message}`)

  return {
    ...shop,
    pricing,
    orderFlow,
    nextSlipNo: slip.data,
    lastBackup: last.map(toBackupRun)[0] ?? null,
    lastGoodBackup: lastGood.map(toBackupRun)[0] ?? null,
  }
}

export type SettingsGarment = { id: string; name: string; archived: boolean; fieldCount: number }

/** Every garment, archived ones too, in the shop's order, with how many fields each has in use. */
export async function listSettingsGarments(db: DB): Promise<SettingsGarment[]> {
  const rows = await db.query<{ id: string; name: string; archived_at: string | null; field_count: number }>(
    `select g.id, g.name, g.archived_at,
            (select count(*)::int from public.measurement_fields f
              where f.garment_type_id = g.id and f.archived_at is null) as field_count
       from public.garment_types g order by g.sort_order, g.name`,
  )
  return rows.map((garment) => ({
    id: garment.id,
    name: garment.name,
    archived: garment.archived_at !== null,
    fieldCount: garment.field_count,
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
  const [garments, rows, inUse] = await Promise.all([
    db.query<{ id: string; name: string; archived_at: string | null }>(
      'select id, name, archived_at from public.garment_types where id = $1',
      [garmentId],
    ),
    db.query<{ id: string; label: string; field_type: FieldType; choices: string[] | null; archived_at: string | null }>(
      `select id, label, field_type, choices, archived_at from public.measurement_fields
        where garment_type_id = $1 order by sort_order, label`,
      [garmentId],
    ),
    db.rpc<string[]>('fields_in_use', { p_garment_type_id: garmentId }),
  ])
  if (inUse.error) throw new Error(`Could not check which fields are in use: ${inUse.error.message}`)
  const garment = garments[0]
  if (!garment) return null

  const used = new Set(inUse.data)
  const fields = rows.map(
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
    id: garment.id,
    name: garment.name,
    archived: garment.archived_at !== null,
    fields: fields.filter((field) => !field.archived),
    archivedFields: fields.filter((field) => field.archived),
  }
}
