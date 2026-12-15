import { expect, test, type Page } from '@playwright/test'
import pg from 'pg'
import { bookOrder } from './helpers'

const statusStep = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name, exact: true })
const filters = (page: Page) => page.getByRole('navigation', { name: 'Filter orders' })
const ordersList = (page: Page) => page.getByRole('list', { name: 'Orders' })

test('a delivered order is on the Orders page without searching for it', async ({ page }) => {
  const { customer } = await bookOrder(page)
  await statusStep(page, 'Ready').click()
  await expect(statusStep(page, 'Ready')).toHaveAttribute('aria-pressed', 'true')
  await statusStep(page, 'Delivered').click()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')

  // Home lists what is due, so the delivered order is gone from it.
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Due for delivery' }).getByText(customer.name)).toHaveCount(0)

  // The Orders tab has every order, delivered ones too, newest first: this one is at the top.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Orders' }).click()
  await expect(page).toHaveURL(/\/orders$/)
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page')
  const first = ordersList(page).getByRole('link').first()
  await expect(first).toContainText(customer.name)
  await expect(first).toContainText('Delivered')
  await expect(first).toContainText(/#\d+/)

  // Filters: Delivered has it, Open does not.
  await filters(page).getByRole('link', { name: 'Delivered' }).click()
  await expect(page).toHaveURL(/filter=delivered/)
  await expect(filters(page).getByRole('link', { name: 'Delivered' })).toHaveAttribute('aria-current', 'page')
  await expect(ordersList(page).getByRole('link').filter({ hasText: customer.name })).toHaveCount(1)

  await filters(page).getByRole('link', { name: 'Open' }).click()
  await expect(page).toHaveURL(/filter=open/)
  await expect(ordersList(page).getByRole('link').filter({ hasText: customer.name })).toHaveCount(0)

  // Opening a row goes to the order.
  await filters(page).getByRole('link', { name: 'All' }).click()
  await ordersList(page).getByRole('link').filter({ hasText: customer.name }).click()
  await expect(page.getByRole('link', { name: customer.name })).toBeVisible()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')
})

/** How many orders the dev database has: Show more only appears past one page. */
async function orderCount(): Promise<number> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rows } = await client.query('select count(*)::int as n from public.orders')
    return rows[0].n
  } finally {
    await client.end()
  }
}

test('Show more adds a page of older orders, and a made-up filter shows everything', async ({ page }) => {
  await bookOrder(page)
  test.skip((await orderCount()) <= 30, 'Needs more than one page (30) of orders in the dev database')
  await page.goto('/orders')
  const rows = ordersList(page).getByRole('link')
  await expect(rows.first()).toBeVisible()
  const firstPage = await rows.count()
  // One page is 30 orders.
  expect(firstPage).toBe(30)

  await page.getByRole('link', { name: 'Show more' }).click()
  await expect(page).toHaveURL(/limit=60/)
  await expect(rows).not.toHaveCount(30)
  expect(await rows.count()).toBeGreaterThan(30)

  await page.goto('/orders?filter=nonsense&limit=abc')
  await expect(filters(page).getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page')
  await expect(ordersList(page).getByRole('link').first()).toBeVisible()
})
