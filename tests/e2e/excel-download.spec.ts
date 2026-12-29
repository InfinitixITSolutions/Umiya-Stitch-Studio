import ExcelJS from 'exceljs'
import { expect, test } from '@playwright/test'

test('Download Excel saves the orders as one sheet a person can read', async ({ page }) => {
  await page.goto('/settings')
  const downloading = page.waitForEvent('download')
  await page.getByRole('region', { name: 'Backup' }).getByRole('button', { name: 'Download Excel' }).click()
  const file = await downloading

  expect(file.suggestedFilename()).toMatch(/^umiya-data-\d{4}-\d{2}-\d{2}\.xlsx$/)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(await file.path())

  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Orders'])
  const headings = (workbook.worksheets[0].getRow(3).values as unknown[]).filter(Boolean)
  expect(headings).toEqual([
    'Slip no.', 'Customer', 'Mobile', 'Other mobile', 'Booked on', 'Delivery', 'Status', 'Items',
    'Total ₹', 'Paid ₹', 'Balance due ₹', 'Refund due ₹', 'Payments', 'Measurements', 'Tailor', 'Notes',
  ])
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
