import ExcelJS from 'exceljs'
import { BACKUP_TABLES, exportJson, exportSheet } from '@/server/backup/export'
import { createServiceDb } from '@/server/db'
import { asOwner } from './helpers'

it('exports every backup table as JSON', async () => {
  const { json, counts } = await exportJson(createServiceDb())

  expect(Object.keys(counts).sort()).toEqual([...BACKUP_TABLES].sort())
  expect(counts.garment_types).toBeGreaterThanOrEqual(8)
  // The tailors list is backed up with the orders that name them.
  expect(BACKUP_TABLES).toContain('tailors')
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
}, 60_000)

it('exports one Excel sheet with a row for every order', async () => {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load((await exportSheet(createServiceDb())) as unknown as ArrayBuffer)

  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Orders'])
  const slips: unknown[] = []
  workbook.worksheets[0].getColumn(1).eachCell((cell, row) => {
    if (row > 3) slips.push(cell.value)
  })
  const orders = await asOwner((q) => q<{ slip_no: number }>('select slip_no from public.orders order by slip_no desc'))
  expect(slips.filter((slip) => slip !== null)).toEqual(orders.map((order) => order.slip_no))
}, 60_000)
