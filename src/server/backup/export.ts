import 'server-only'
import { todayIso } from '@/lib/dates'
import type { DB } from '@/server/db'
import { readSheetData } from './sheet-data'
import { buildOrderSheet } from './sheet-workbook'

/** Every table the shop's data lives in, in the order a restore would load them. */
export const BACKUP_TABLES = [
  'shop_settings',
  'accounts',
  'people',
  'garment_types',
  'measurement_fields',
  'tailors',
  'measurement_sets',
  'orders',
  'order_items',
  'payments',
  'payment_audit',
  'shop_members',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

/** Rows read per query, so a big table is not held in one result. */
const PAGE_SIZE = 5000

type Row = Record<string, unknown>

/** Reads every row of every backup table and returns it as JSON, for a restore. */
export async function exportJson(db: DB): Promise<{ json: string; counts: Record<string, number> }> {
  const tables = {} as Record<BackupTable, Row[]>
  const counts: Record<string, number> = {}
  for (const table of BACKUP_TABLES) {
    tables[table] = await readAll(db, table)
    counts[table] = tables[table].length
  }
  return { json: JSON.stringify({ exported_at: new Date().toISOString(), tables }), counts }
}

/** The shop's orders and customers as one Excel sheet, for people to read. It cannot be restored from. */
export async function exportSheet(db: DB): Promise<Buffer> {
  return buildOrderSheet(await readSheetData(db), todayIso())
}

async function readAll(db: DB, table: BackupTable): Promise<Row[]> {
  // Pages in a fixed order (the primary key), so none is read twice or missed.
  const key = table === 'shop_members' ? 'user_id' : 'id'
  const rows: Row[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    // The table and key names come from BACKUP_TABLES above, never from a visitor.
    const page = await db.query(`select * from public.${table} order by ${key} limit ${PAGE_SIZE} offset ${offset}`)
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}
