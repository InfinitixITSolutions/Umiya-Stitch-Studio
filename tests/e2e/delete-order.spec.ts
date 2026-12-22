import { expect, test, type Page } from '@playwright/test'
import { bookOrder } from './helpers'

const statusStep = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name, exact: true })
const ordersList = (page: Page) => page.getByRole('list', { name: 'Orders' })

test('a delivered order is deleted for good, after asking', async ({ page }) => {
  const { customer, orderPath } = await bookOrder(page)
  const slip = (await page.getByRole('heading', { name: /^Slip #\d+$/ }).innerText()).replace('Slip #', '')
  await statusStep(page, 'Ready').click()
  await expect(statusStep(page, 'Ready')).toHaveAttribute('aria-pressed', 'true')
  await statusStep(page, 'Delivered').click()
  await expect(statusStep(page, 'Delivered')).toHaveAttribute('aria-pressed', 'true')

  // A delivered order is locked for editing, but still has the menu, with Delete and without Cancel.
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Delete order' }).click()

  // Asking first: closing the sheet keeps the order.
  const sheet = page.getByRole('dialog', { name: `Delete slip #${slip}?` })
  await expect(sheet).toContainText("This can't be undone")
  await expect(sheet).toContainText('₹1,000 of payments')
  await sheet.getByRole('button', { name: 'Keep order' }).click()
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`${orderPath}$`))

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Delete order' }).click()
  await page.getByRole('dialog', { name: `Delete slip #${slip}?` }).getByRole('button', { name: 'Delete order' }).click()

  // Back on the Orders list, where the order is gone.
  await expect(page).toHaveURL(/\/orders$/)
  await expect(ordersList(page).getByRole('link').filter({ hasText: customer.name })).toHaveCount(0)

  // Its own page is gone too, and the customer has no orders left.
  await page.goto(orderPath)
  await expect(page.getByRole('heading', { name: `Slip #${slip}` })).toHaveCount(0)
  await page.goBack()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('region', { name: 'Due for delivery' }).getByText(customer.name)).toHaveCount(0)
})
