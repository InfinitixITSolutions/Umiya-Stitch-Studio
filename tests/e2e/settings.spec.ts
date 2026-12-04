import { expect, test, type Page } from '@playwright/test'
import { createCustomer, garmentRow, randomCustomer } from './helpers'

/** A garment's row in Settings → Garments, e.g. "Koti · 1 field". */
const settingsGarment = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Garments' }).getByRole('link', { name: new RegExp(`^${name}\\b`) })

async function openGarmentSettings(page: Page, name: string) {
  await page.goto('/settings')
  await settingsGarment(page, name).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

test('add a field and see it when measuring', async ({ page }) => {
  // e2e data stays in the dev database: a label of its own, archived again at the end.
  const label = `Chest ${randomCustomer('x').nameToken}`
  await openGarmentSettings(page, 'Koti')

  await page.getByRole('button', { name: 'Add field' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add field' })
  await sheet.getByRole('textbox', { name: 'Label' }).fill(label)
  await expect(sheet.getByRole('button', { name: 'Number', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Save field' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('region', { name: 'Fields' })).toContainText(label)

  const customer = randomCustomer('E2E Settings')
  await createCustomer(page, customer)
  await garmentRow(page, 'Koti').click()
  await expect(page.getByRole('textbox', { name: label, exact: true })).toBeVisible()

  await openGarmentSettings(page, 'Koti')
  await page.getByRole('region', { name: 'Fields' }).getByRole('button', { name: new RegExp(`^${label}`) }).click()
  await page.getByRole('dialog', { name: 'Edit field' }).getByRole('button', { name: 'Archive field' }).click()
  await expect(page.getByRole('region', { name: 'Fields' })).not.toContainText(label)
})

test('slip start cannot go backwards', async ({ page }) => {
  await page.goto('/settings')
  const slips = page.getByRole('region', { name: 'Slip numbers' })
  await expect(slips).toContainText(/Next slip: #\d+/)

  await slips.getByRole('button', { name: 'Change' }).click()
  const sheet = page.getByRole('dialog', { name: 'Next slip number' })
  await sheet.getByRole('textbox', { name: 'Next slip number' }).fill('1')
  await sheet.getByRole('button', { name: 'Save' }).click()

  await expect(sheet).toContainText(/Must be higher than the last slip #\d+/)
})
