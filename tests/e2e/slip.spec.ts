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

/** Picks the paper (and the text size, for a roll) in Settings, waiting until each is saved. */
async function pickPaper(page: Page, paper: 'A5' | '80 mm' | '58 mm', textSize?: 'Normal' | 'Large' | 'Extra large') {
  await page.goto('/settings')
  for (const [group, name] of [['Paper', paper], ['Text size', textSize]] as const) {
    if (!name) continue
    const button = page.getByRole('group', { name: group }).getByRole('button', { name, exact: true })
    await expect(button).toBeVisible()
    if ((await button.getAttribute('aria-pressed')) === 'true') continue
    const saved = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings',
    )
    await button.click()
    await saved
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
}

/** Prints the page as the printer gets it: the size of every page, in mm. */
async function printedPages(page: Page, path: string) {
  const pdf = (await page.pdf({ path, preferCSSPageSize: true })).toString('latin1')
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map(([, width, length]) => ({
    width: Math.round((Number(width) / 72) * 25.4),
    length: Math.round((Number(length) / 72) * 25.4),
  }))
}

/** Books a shirt for a new customer with a chest measurement, and stops on the order page. */
async function bookMeasuredShirt(page: Page) {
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
}

// Every run shares these settings: leave them as a new shop has them, both switches off and on A5.
test.afterEach(async ({ page }) => {
  await pickPaper(page, 'A5')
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
  await bookMeasuredShirt(page)

  await page.getByRole('link', { name: 'Print slip' }).click()
  await page.getByRole('button', { name: 'Measurements', exact: true }).click()
  const sheet = page.getByRole('region', { name: 'Measurement sheet' })
  await expect(sheet).toContainText('Shirt')
  await expect(sheet).toContainText('Chest')
  await expect(sheet).toContainText('33.5')
  await expect(sheet).not.toContainText('₹')
  await sheet.screenshot({ path: 'test-results/measurement-sheet.png' })
})

test('the bill and the measurements each print on one page of the thermal roll', async ({ page }) => {
  await setSlipButtons(page, { print: true, share: false })
  await pickPaper(page, '80 mm', 'Large')
  await bookMeasuredShirt(page)
  await page.getByRole('link', { name: 'Print slip' }).click()

  await expect(page.getByRole('region', { name: 'Slip', exact: true })).toBeVisible()
  const bill = await printedPages(page, 'test-results/roll-bill.pdf')
  expect(bill).toHaveLength(1)
  expect(bill[0].width).toBe(80)

  await page.getByRole('button', { name: 'Measurements', exact: true }).click()
  const sheet = page.getByRole('region', { name: 'Measurement sheet' })
  await expect(sheet.getByText('33.5')).toHaveCSS('font-size', '29.3333px') // 22 pt
  const measurements = await printedPages(page, 'test-results/roll-sheet.pdf')
  expect(measurements).toHaveLength(1)
  expect(measurements[0].width).toBe(80)
  // Only as long as what is on it: no blank tail.
  const shown = await sheet.evaluate((node) => (node.firstElementChild!.getBoundingClientRect().height / 96) * 25.4)
  expect(measurements[0].length).toBeLessThanOrEqual(Math.max(81, Math.ceil(shown) + 9))
})
