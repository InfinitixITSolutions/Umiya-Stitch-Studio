import ExcelJS from 'exceljs'
import { expect, test } from '@playwright/test'

test('Download Excel saves the shop data as a spreadsheet with a sheet for each table', async ({ page }) => {
  await page.goto('/settings')
  const downloading = page.waitForEvent('download')
  await page.getByRole('region', { name: 'Backup' }).getByRole('button', { name: 'Download Excel' }).click()
  const file = await downloading

  expect(file.suggestedFilename()).toMatch(/^umiya-data-\d{4}-\d{2}-\d{2}\.xlsx$/)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(await file.path())

  const sheets = workbook.worksheets.map((sheet) => sheet.name)
  expect(sheets).toEqual(expect.arrayContaining(['accounts', 'people', 'orders', 'order_items', 'payments', 'tailors']))
  // A header row on every sheet that has data, and nothing that holds a login.
  const headers = workbook.worksheets.flatMap((sheet) => (sheet.getRow(1).values as unknown[]).filter(Boolean).map(String))
  expect(headers).toEqual(expect.arrayContaining(['slip_no', 'tailor_name']))
  expect(sheets).not.toContain('app_users')
  expect(headers.filter((header) => /password|hash|secret/i.test(header))).toEqual([])
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeEnabled()
})

test.describe('logged out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('the export answers 401, with no data', async ({ request }) => {
    const response = await request.get('/api/export')
    expect(response.status()).toBe(401)
    expect(await response.json()).toEqual({ error: 'signed_out' })
    expect(response.headers()['content-type']).not.toContain('spreadsheet')
  })
})
