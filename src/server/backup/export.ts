import 'server-only'
import ExcelJS from 'exceljs'
import type { DB } from '@/server/db'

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

/**
 * Reads every row of every backup table and
 * returns it as JSON, for a restore, and as a spreadsheet with one sheet per table, to read.
 */
export async function exportAll(db: DB): Promise<{ json: string; xlsx: Buffer; counts: Record<string, number> }> {
  const tables = {} as Record<BackupTable, Row[]>
  const counts: Record<string, number> = {}
  for (const table of BACKUP_TABLES) {
    tables[table] = await readAll(db, table)
    counts[table] = tables[table].length
  }
  const json = JSON.stringify({ exported_at: new Date().toISOString(), tables })
  return { json, xlsx: await toWorkbook(tables), counts }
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

async function toWorkbook(tables: Record<BackupTable, Row[]>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Umiya Cutpiece'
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

/** A spreadsheet cell holds at most 32,767 letters. */
const MAX_CELL_CHARS = 32_000

/** Measurements and other JSON go in as text; everything else as it is. */
function cellValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null
  // The logo is a long picture text: the JSON backup has all of it.
  if (typeof value === 'string') return value.length > MAX_CELL_CHARS ? '(too long for a spreadsheet, see the JSON backup)' : value
  if (typeof value === 'number' || typeof value === 'boolean') return value
  return JSON.stringify(value)
}
