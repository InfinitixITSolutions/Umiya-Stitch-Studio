import { expect, test, type Page } from '@playwright/test'
import { createCustomer, itemLine, randomCustomer } from './helpers'

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click()
const oneTotalSwitch = (page: Page) => page.getByRole('switch', { name: 'One total per order' })

/** Clicks a switch and waits for the save to reach the server: the screen shows the new state before then. */
async function flip(page: Page, toggle: ReturnType<typeof oneTotalSwitch>) {
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings')
  await toggle.click()
  await saved
}

async function setOneTotal(page: Page, on: boolean) {
  await page.goto('/settings')
  const toggle = oneTotalSwitch(page)
  if ((await toggle.isChecked()) !== on) await flip(page, toggle)
  await expect(toggle).toBeChecked({ checked: on })
  // A fresh load shows what was saved.
  await page.reload()
  await expect(oneTotalSwitch(page)).toBeChecked({ checked: on })
}

async function setPrintSlip(page: Page, on: boolean) {
  await page.goto('/settings')
  const toggle = page.getByRole('switch', { name: 'Print slip' })
  if ((await toggle.isChecked()) !== on) await flip(page, toggle)
  await expect(toggle).toBeChecked({ checked: on })
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Print slip' })).toBeChecked({ checked: on })
}

// The settings are shared by every test on the dev database: always put them back, even after a timeout.
test.afterEach(async ({ page }) => {
  await setOneTotal(page, false)
  await setPrintSlip(page, false)
})

test('book an order with one total instead of item rates', async ({ page }) => {
  await setOneTotal(page, true)
  await setPrintSlip(page, true)

  const customer = randomCustomer('E2E OneTotal')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()

  // 1 Items: no rate on the pieces.
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await page.getByRole('button', { name: 'Pant', exact: true }).click()
  await expect(itemLine(page, 'Shirt')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Rate' })).toHaveCount(0)
  await next(page)
  await next(page) // measurements: nothing to fill

  // 3 The whole order is one amount, and the advance comes after it.
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('textbox', { name: 'Order total' }).fill('2500')
  await page.getByRole('textbox', { name: 'Advance paid' }).fill('1000')
  await expect(page.getByRole('textbox', { name: /Discount amount|Extra amount/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Save order' }).click()

  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await expect(page.getByText('Total ₹2,500')).toBeVisible()
  await expect(page.getByText('₹1,500 due').first()).toBeVisible()
  // The pieces carry no price (by role: the form just left stays in the page, hidden).
  await expect(page.getByRole('group', { name: 'Shirt' })).not.toContainText('Not set')


  // The slip carries the total only.
  await page.getByRole('link', { name: 'Print slip' }).click()
  const slip = page.getByRole('region', { name: 'Slip' })
  await expect(slip).toContainText('Total₹2,500')
  await expect(slip).toContainText('Paid₹1,000')
  await expect(slip).toContainText('Remaining₹1,500')
  await expect(slip.getByRole('columnheader', { name: 'Rate' })).toHaveCount(0)
  await expect(slip.getByRole('columnheader', { name: 'Amount' })).toHaveCount(0)
  await page.goBack()

  // Editing keeps it a one-total order: the total is what changes.
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await next(page)
  await next(page)
  const total = page.getByRole('textbox', { name: 'Order total' })
  await expect(total).toHaveValue('2500')
  await total.fill('2800')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Total ₹2,800')).toBeVisible()
})

test('an order typed with item rates is not lost when the shop switches to one total', async ({ page }) => {
  const customer = randomCustomer('E2E Switch')
  await createCustomer(page, customer)
  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Pant', exact: true }).click()
  await itemLine(page, 'Pant').getByRole('textbox', { name: 'Rate' }).fill('1200')
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith('umiya:order-draft:'))))
    .toBe(true)
  const newOrderUrl = page.url()

  await setOneTotal(page, true)
  await page.goto(newOrderUrl)

  await expect(page.getByText('Continuing your unsaved order')).toBeVisible()
  await expect(page.getByText(/prices one total per order.*₹1,200/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Rate' })).toHaveCount(0)
  await next(page)
  await next(page)
  await expect(page.getByRole('textbox', { name: 'Order total' })).toHaveValue('1200')
})
