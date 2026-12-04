import { createClient } from '@supabase/supabase-js'
import ExcelJS from 'exceljs'
import { BACKUP_TABLES, exportAll } from '@/server/backup/export'
import type { Database } from '@/types/database'
import { asOwner } from './helpers'

// Reads through the API with the service role, as the weekly job does; the counts are checked
// against the database itself (as postgres, through TEST_DATABASE_URL).
function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.test.local')
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

it('exports every backup table', async () => {
  const { json, xlsx, counts } = await exportAll(serviceClient())

  expect(Object.keys(counts).sort()).toEqual([...BACKUP_TABLES].sort())
  expect(counts.garment_types).toBeGreaterThanOrEqual(8)
  expect(counts.shop_settings).toBe(1)
  const inDatabase = await asOwner(async (q) => {
    const result: Record<string, number> = {}
    for (const table of BACKUP_TABLES) result[table] = (await q<{ n: number }>(`select count(*)::int as n from public.${table}`))[0].n
    return result
  })
  expect(counts).toEqual(inDatabase)

  const parsed = JSON.parse(json) as { exported_at: string; tables: Record<string, unknown[]> }
  expect(Date.parse(parsed.exported_at)).not.toBeNaN()
  for (const table of BACKUP_TABLES) expect(parsed.tables[table]).toHaveLength(counts[table])

  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(xlsx as unknown as ArrayBuffer)
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([...BACKUP_TABLES])
  const garments = workbook.getWorksheet('garment_types')!
  expect(garments.getRow(1).values).toEqual(expect.arrayContaining(['id', 'name', 'sort_order']))
  expect(garments.rowCount).toBe(counts.garment_types + 1)
}, 60_000)
