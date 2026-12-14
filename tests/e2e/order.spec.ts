import { expect, test, type Page } from '@playwright/test'
import { createCustomer, itemLine, randomCustomer, saveMeasurements, type TestCustomer } from './helpers'

const searchResult = (page: Page, customer: TestCustomer) =>
  page.getByRole('list', { name: 'Search results' }).getByRole('link', { name: new RegExp(customer.name) })

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click()

/** The slip number in the order page's heading, once the order page is showing. */
async function slipNumber(page: Page) {
  const heading = page.getByRole('heading', { name: /^Slip #\d+$/ })
  await expect(heading).toBeVisible()
  return Number((await heading.textContent())?.replace(/\D/g, ''))
}

test('book an order for a returning customer', async ({ page }) => {
  const customer = randomCustomer('E2E Order')
  await createCustomer(page, customer)
  await saveMeasurements(page, 'Shirt', { Chest: '33.5' })

  await page.goto('/')
  await page.getByRole('searchbox', { name: 'Search customers' }).fill(customer.mobile.slice(-4))
  await searchResult(page, customer).click()
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()

  // 1 Items
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await itemLine(page, 'Shirt').getByRole('button', { name: 'Increase quantity' }).click()
  await itemLine(page, 'Shirt').getByRole('textbox', { name: 'Rate' }).fill('800')
  await page.getByRole('button', { name: 'Pant', exact: true }).click()
  await itemLine(page, 'Pant').getByRole('textbox', { name: 'Rate' }).fill('1200')
  await expect(page.getByLabel('Order total')).toHaveText('₹2,800')
  await next(page)

  // 2 Measurements
  await expect(page.getByRole('region', { name: 'Shirt' })).toContainText('Same as last time ✓')
  await next(page)

  // 3 Dates & payment
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('textbox', { name: 'Advance paid' }).fill('1000')
  await page.getByRole('button', { name: 'Cash', exact: true }).click()
  await page.getByRole('button', { name: 'Save order' }).click()

  const slip = await slipNumber(page)
  expect(slip).toBeGreaterThanOrEqual(1745)
  await expect(page.getByText('₹1,800 due').first()).toBeVisible()

  // Back goes to the customer, who now shows this order.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Last order' })).toContainText(`#${slip}`)
  await expect(page.getByRole('region', { name: 'Last order' })).toContainText('₹1,800 due')
})

test('an unsaved order survives a reload', async ({ page }) => {
  const customer = randomCustomer('E2E Draft')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()

  await page.getByRole('button', { name: 'Kurta', exact: true }).click()
  await itemLine(page, 'Kurta').getByRole('textbox', { name: 'Rate' }).fill('950')
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith('umiya:order-draft:'))))
    .toBe(true)
  await page.reload()

  await expect(page.getByText('Continuing your unsaved order')).toBeVisible()
  await expect(itemLine(page, 'Kurta').getByRole('textbox', { name: 'Rate' })).toHaveValue('950')
})

test('New order in the bottom bar starts by finding the customer', async ({ page }) => {
  const customer = randomCustomer('E2E Pick')
  await createCustomer(page, customer)

  await page.goto('/')
  await page.getByRole('link', { name: 'New order' }).click()
  // Wait for the picker: until it shows, Home's own search box is still on screen.
  await expect(page.getByRole('heading', { name: 'New order' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search customers' }).fill(customer.mobile.slice(-4))
  await searchResult(page, customer).click()

  await expect(page.getByRole('button', { name: customer.name, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Shirt', exact: true })).toBeVisible()
})

test('edit an order: change a rate and add an alteration', async ({ page }) => {
  const customer = randomCustomer('E2E Edit')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Pant', exact: true }).click()
  await itemLine(page, 'Pant').getByRole('textbox', { name: 'Rate' }).fill('1200')
  await next(page)
  await next(page)
  await page.getByRole('button', { name: '+3 days' }).click()
  await page.getByRole('button', { name: 'Save order' }).click()
  const slip = await slipNumber(page)
  await expect(page.getByText('₹1,200 due').first()).toBeVisible()

  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await itemLine(page, 'Pant').getByRole('textbox', { name: 'Rate' }).fill('1300')
  await page.getByRole('button', { name: 'Other', exact: true }).click()
  await page.getByRole('textbox', { name: 'Item name' }).fill('Alteration')
  await itemLine(page, 'Alteration').getByRole('textbox', { name: 'Rate' }).fill('150')
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Save changes' }).click()

  expect(await slipNumber(page)).toBe(slip)
  await expect(page.getByText('₹1,450 due').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Items' })).toContainText('Alteration')
})
