import { expect, test, type Page } from '@playwright/test'
import { createCustomer, randomCustomer } from './helpers'

/** Settings are shared by every run: each change waits until it is saved. */
async function saveSetting(page: Page, change: () => Promise<void>) {
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings')
  await change()
  await saved
}

async function pickFlow(page: Page, name: 'Detailed' | 'Simple') {
  await page.goto('/settings')
  const button = page.getByRole('group', { name: 'Order flow' }).getByRole('button', { name })
  await expect(button).toBeVisible()
  if ((await button.getAttribute('aria-pressed')) !== 'true') await saveSetting(page, () => button.click())
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

async function setPrint(page: Page, on: boolean) {
  await page.goto('/settings')
  const control = page.getByRole('switch', { name: 'Print slip' })
  await expect(control).toBeVisible()
  if ((await control.isChecked()) !== on) await saveSetting(page, () => control.click())
}

test.afterEach(async ({ page }) => {
  await pickFlow(page, 'Detailed')
  await setPrint(page, false)
})

test('a kurta is booked with the shirt measurements, printed with them, and edited the same way later', async ({ page }) => {
  await setPrint(page, true)
  await pickFlow(page, 'Simple')
  const customer = randomCustomer('E2E Simple')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()

  // 1 Measurements
  const block = (name: string) => page.getByRole('region', { name, exact: true })
  const chest = block('Shirt').getByRole('textbox', { name: 'Chest', exact: true })
  await chest.fill('33.5')
  await block('Shirt').getByRole('textbox', { name: 'Shoulder', exact: true }).fill('18')
  await block('Other garments').getByRole('textbox', { name: 'Kurta', exact: true }).fill('39.5')
  // The chips under a focused measurement fit the narrowest phone.
  await page.setViewportSize({ width: 360, height: 780 })
  await chest.focus()
  await page.screenshot({ path: 'test-results/simple-measurements.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // 2 Quantity & payment
  const kurta = page.getByRole('group', { name: 'Kurta', exact: true })
  await kurta.getByRole('button', { name: 'Increase quantity' }).click()
  await kurta.getByRole('textbox', { name: 'Rate' }).fill('950')
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.screenshot({ path: 'test-results/simple-quantity.png', fullPage: true })
  await page.getByRole('button', { name: 'Save order' }).click()

  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await expect(block('Measurements')).toContainText('33.5')
  await page.screenshot({ path: 'test-results/simple-order.png', fullPage: true })
  const orderPath = new URL(page.url()).pathname

  await page.getByRole('link', { name: 'Print slip' }).click()
  await page.getByRole('button', { name: 'Measurements', exact: true }).click()
  const sheet = page.getByRole('region', { name: 'Measurement sheet' })
  await expect(sheet).toContainText('Kurta ×1')
  await expect(sheet).toContainText('33.5')
  await sheet.screenshot({ path: 'test-results/simple-sheet.png' })

  // Back on Detailed, this order still opens as it was made.
  await pickFlow(page, 'Detailed')
  await page.goto(orderPath)
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await expect(chest).toHaveValue('33.5')
  await chest.fill('34')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(block('Measurements')).toContainText('34')
})
