import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import ExcelJS from 'exceljs'

/** Every table the shop's data lives in, in the order a restore would load them. */
export const BACKUP_TABLES = [
  'shop_settings',
  'accounts',
  'people',
  'garment_types',
  'measurement_fields',
  'measurement_sets',
  'orders',
  'order_items',
  'payments',
  'payment_audit',
  'shop_members',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

/** Rows read per request: the API's limit. */
const PAGE_SIZE = 1000

type Row = Record<string, unknown>

/**
 * Reads every row of every backup table (with the service role, past Row Level Security) and
 * returns it as JSON, for a restore, and as a spreadsheet with one sheet per table, to read.
 */
export async function exportAll(db: SupabaseClient): Promise<{ json: string; xlsx: Buffer; counts: Record<string, number> }> {
  const tables = {} as Record<BackupTable, Row[]>
  const counts: Record<string, number> = {}
  for (const table of BACKUP_TABLES) {
    tables[table] = await readAll(db, table)
    counts[table] = tables[table].length
  }
  const json = JSON.stringify({ exported_at: new Date().toISOString(), tables })
  return { json, xlsx: await toWorkbook(tables), counts }
}

async function readAll(db: SupabaseClient, table: BackupTable): Promise<Row[]> {
  // Pages in a fixed order (the primary key), so none is read twice or missed.
  const key = table === 'shop_members' ? 'user_id' : 'id'
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db
      .from(table)
      .select('*')
      .order(key)
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`Could not read ${table}: ${error.message}`)
    rows.push(...(data as Row[]))
    if (data.length < PAGE_SIZE) return rows
  }
}

async function toWorkbook(tables: Record<BackupTable, Row[]>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Umiya Stitch Studio'
  workbook.created = new Date()
  for (const table of BACKUP_TABLES) {
    const rows = tables[table]
    const sheet = workbook.addWorksheet(table, { views: [{ state: 'frozen', ySplit: 1 }] })
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
    sheet.columns = columns.map((key) => ({ header: key, key, width: Math.min(Math.max(key.length + 2, 12), 40) }))
    for (const row of rows) sheet.addRow(Object.fromEntries(columns.map((key) => [key, cellValue(row[key])])))
    sheet.getRow(1).font = { bold: true }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

/** Measurements and other JSON go in as text; everything else as it is. */
function cellValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  return JSON.stringify(value)
}
