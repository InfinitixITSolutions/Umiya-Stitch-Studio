import { expect, test, type Page } from '@playwright/test'
import { createCustomer, itemLine, randomCustomer } from './helpers'

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click()

/** The order page's money summary, with the big "₹X due" badge. */
const amount = (page: Page) => page.getByRole('region', { name: 'Amount' })
const statusStep = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name, exact: true })
const itemCard = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Items' }).getByRole('group', { name, exact: true })
const editLink = (page: Page) => page.getByRole('link', { name: 'Edit', exact: true })

/** Books Shirt ×2 at ₹800 and a Pant at ₹1,200 (₹2,800) with a ₹1,000 advance, for a new customer. */
async function bookOrder(page: Page) {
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

/** Opens "Add payment", types the amount (and method), saves, and waits for the sheet to close. */
async function addPayment(page: Page, rupees: string, method?: string) {
  await page.getByRole('button', { name: 'Add payment' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add payment' })
  await sheet.getByRole('textbox', { name: 'Amount' }).fill(rupees)
  if (method) await sheet.getByRole('button', { name: method, exact: true }).click()
  await sheet.getByRole('button', { name: 'Save payment' }).click()
  await expect(sheet).toBeHidden()
}

test('part payments, refund, delete and delivery lock', async ({ page }) => {
  const { orderPath } = await bookOrder(page)
  await expect(amount(page)).toContainText('₹1,800 due')

  // The sheet starts with what is left to pay.
  await page.getByRole('button', { name: 'Add payment' }).click()
  await expect(page.getByRole('dialog', { name: 'Add payment' }).getByRole('textbox', { name: 'Amount' })).toHaveValue('1800')
  await page.getByRole('dialog', { name: 'Add payment' }).getByRole('button', { name: 'Cancel' }).click()

  await addPayment(page, '500', 'UPI')
  await expect(amount(page)).toContainText('₹1,300 due')
  await expect(page.getByRole('region', { name: 'Payments' })).toContainText('UPI')

  await addPayment(page, '2000')
  await expect(amount(page)).toContainText('Refund due ₹700')

  await page.getByRole('region', { name: 'Payments' }).getByRole('button', { name: 'Delete ₹2,000 payment' }).click()
  await page.getByRole('dialog', { name: 'Delete ₹2,000 payment?' }).getByRole('button', { name: 'Delete payment' }).click()
  await expect(amount(page)).toContainText('₹1,300 due')

  // Handing over the pieces one by one: the last one delivers the order, which locks it.
  await itemCard(page, 'Shirt').getByRole('switch', { name: 'Delivered' }).click()
  await expect(itemCard(page, 'Shirt').getByRole('switch', { name: 'Delivered' })).toBeChecked()
  await expect(statusStep(page, 'Booked')).toHaveAttribute('aria-pressed', 'true')
  await itemCard(page, 'Pant').getByRole('switch', { name: 'Delivered' }).click()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')
  await expect(editLink(page)).toHaveCount(0)

  // All of it was saved.
  await page.reload()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')
  await expect(amount(page)).toContainText('₹1,300 due')
  await expect(itemCard(page, 'Pant').getByRole('switch', { name: 'Delivered' })).toBeChecked()

  await page.goto(`${orderPath}/edit`)
  await expect(page.getByText("This order is delivered and can't be edited")).toBeVisible()
})

test('mark ready, undo a delivery, and cancel an order', async ({ page }) => {
  const { customer } = await bookOrder(page)

  await statusStep(page, 'Ready').click()
  await expect(statusStep(page, 'Ready')).toHaveAttribute('aria-pressed', 'true')
  await statusStep(page, 'Delivered').click()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')
  await expect(editLink(page)).toHaveCount(0)
  await expect(itemCard(page, 'Pant').getByRole('switch', { name: 'Delivered' })).toBeChecked()

  // Going back from Delivered asks first: it reopens the order.
  await statusStep(page, 'Ready').click()
  await page.getByRole('dialog', { name: 'Undo delivery?' }).getByRole('button', { name: 'Undo delivery' }).click()
  await expect(statusStep(page, 'Ready')).toHaveAttribute('aria-pressed', 'true')
  await expect(editLink(page)).toBeVisible()
  await expect(itemCard(page, 'Pant').getByRole('switch', { name: 'Delivered' })).not.toBeChecked()

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Cancel order' }).click()
  const confirm = page.getByRole('dialog', { name: /^Cancel slip #\d+\?$/ })
  await confirm.getByRole('button', { name: 'Cancel order' }).click()

  await expect(page.getByText('This order was cancelled')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Status' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add payment' })).toHaveCount(0)
  await expect(editLink(page)).toHaveCount(0)

  // The page still works after the sheet went away with the menu.
  await page.getByRole('link', { name: customer.name, exact: true }).click()
  await expect(page.getByRole('heading', { name: customer.name })).toBeVisible()
})
