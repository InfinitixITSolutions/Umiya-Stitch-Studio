import { expect, test, type Page } from '@playwright/test'
import { bookOrder, createCustomer, randomCustomer, saveMeasurements } from './helpers'

/** Sets the Settings switches for the slip buttons, waiting until each change is saved. */
async function setSlipButtons(page: Page, wanted: { print: boolean; share: boolean }) {
  await page.goto('/settings')
  const region = page.getByRole('region', { name: 'Slip print & share' })
  for (const [name, on] of [
    ['Print slip', wanted.print],
    ['Share slip', wanted.share],
  ] as const) {
    const control = region.getByRole('switch', { name })
    await expect(control).toBeVisible()
    if ((await control.isChecked()) !== on) {
      const saved = page.waitForResponse(
        (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings',
      )
      await control.click()
      await saved
    }
    await expect(control).toBeChecked({ checked: on })
  }
}

// Every run shares these switches: leave them as a new shop has them, both off.
test.afterEach(async ({ page }) => {
  await setSlipButtons(page, { print: false, share: false })
})

test('slip buttons follow settings', async ({ page }) => {
  await setSlipButtons(page, { print: false, share: false })
  const { orderPath } = await bookOrder(page)
  await expect(page.getByRole('link', { name: /print|share/i })).toHaveCount(0)

  await setSlipButtons(page, { print: true, share: false })
  await page.goto(orderPath)
  await page.getByRole('link', { name: 'Print slip' }).click()

  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)
  // Shirt ×2 at ₹800 and a Pant at ₹1,200, with ₹1,000 paid.
  const slip = page.getByRole('region', { name: 'Slip' })
  await expect(slip).toContainText('₹2,800')
  await expect(slip).toContainText('₹1,800')
})

test('the measurements print on a sheet of their own', async ({ page }) => {
  await setSlipButtons(page, { print: true, share: false })
  const customer = randomCustomer('E2E Sheet')
  await createCustomer(page, customer)
  await saveMeasurements(page, 'Shirt', { Chest: '33.5' })
  await page.goto('/')
  await page.getByRole('searchbox', { name: 'Search customers' }).fill(customer.mobile.slice(-4))
  await page.getByRole('list', { name: 'Search results' }).getByRole('link', { name: new RegExp(customer.name) }).click()
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('button', { name: 'Save order' }).click()
  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()

  await page.getByRole('link', { name: 'Print slip' }).click()
  await page.getByRole('button', { name: 'Measurements', exact: true }).click()
  const sheet = page.getByRole('region', { name: 'Measurement sheet' })
  await expect(sheet).toContainText('Shirt')
  await expect(sheet).toContainText('Chest')
  await expect(sheet).toContainText('33.5')
  await expect(sheet).not.toContainText('₹')
  await sheet.screenshot({ path: 'test-results/measurement-sheet.png' })
})
