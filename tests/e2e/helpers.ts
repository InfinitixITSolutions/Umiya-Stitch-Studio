import { randomInt } from 'node:crypto'
import { expect, type Page } from '@playwright/test'

const digits = (count: number) => Array.from({ length: count }, () => randomInt(10)).join('')
const letters = (count: number) =>
  Array.from({ length: count }, (_, i) => String.fromCharCode((i === 0 ? 65 : 97) + randomInt(26))).join('')

export type TestCustomer = ReturnType<typeof randomCustomer>

/**
 * A customer that no earlier run created: e2e data stays in the dev database.
 * The mobile's last 4 digits start with 0, so searching them cannot match the start
 * of a mobile (always 6–9) or a slip number (1745 and up).
 */
export function randomCustomer(prefix: string) {
  const mobile = `98${digits(4)}0${digits(3)}`
  const nameToken = letters(5)
  return {
    mobile,
    formatted: `${mobile.slice(0, 5)} ${mobile.slice(5)}`,
    nameToken,
    name: `${prefix} ${nameToken}`,
  }
}

// Inputs are found by role, not label: Next keeps recently visited pages in the page (hidden),
// and only role queries skip hidden elements.

/** Adds the customer through the New customer form and waits for their page. */
export async function createCustomer(page: Page, customer: TestCustomer) {
  await page.goto(`/customers/new?mobile=${customer.mobile}`)
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(customer.name)
  await page.getByRole('button', { name: 'Save customer' }).click()
  await expect(page.getByRole('heading', { name: customer.name })).toBeVisible()
}

/** On a customer page: adds a family member, who is then selected. */
export async function addMember(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add member' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
  await page.getByRole('button', { name: 'Save member' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

/** A garment's row in the customer page's Measurements list. */
export const garmentRow = (page: Page, garment: string) =>
  page.getByRole('region', { name: 'Measurements' }).getByRole('link', { name: new RegExp(`^${garment}`) })

/** On a customer page: saves measurements for one garment, e.g. { Chest: '33.5' }, and comes back. */
export async function saveMeasurements(page: Page, garment: string, values: Record<string, string>) {
  await garmentRow(page, garment).click()
  await expect(page.getByRole('heading', { name: garment, exact: true })).toBeVisible()
  for (const [label, value] of Object.entries(values)) {
    await page.getByRole('textbox', { name: label, exact: true }).fill(value)
  }
  await page.getByRole('button', { name: 'Save measurements' }).click()
  await expect(garmentRow(page, garment)).toContainText(Object.values(values)[0])
}

/** On a new or edit order page: the line for one item, e.g. "Shirt". */
export const itemLine = (page: Page, name: string) => page.getByRole('group', { name, exact: true })

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click()

/** Books Shirt ×2 at ₹800 and a Pant at ₹1,200 (₹2,800) with a ₹1,000 advance, for a new customer. */
export async function bookOrder(page: Page) {
  const customer = randomCustomer('E2E Pay')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await itemLine(page, 'Shirt').getByRole('button', { name: 'Increase quantity' }).click()
  await itemLine(page, 'Shirt').getByRole('textbox', { name: 'Rate' }).fill('800')
  await page.getByRole('button', { name: 'Pant', exact: true }).click()
  await itemLine(page, 'Pant').getByRole('textbox', { name: 'Rate' }).fill('1200')
  await next(page)
  await next(page)
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('textbox', { name: 'Advance paid' }).fill('1000')
  await page.getByRole('button', { name: 'Save order' }).click()
  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  return { customer, orderPath: new URL(page.url()).pathname }
}
