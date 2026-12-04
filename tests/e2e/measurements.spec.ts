import { expect, test, type Page } from '@playwright/test'
import { addMember, createCustomer, randomCustomer } from './helpers'

const garmentRow = (page: Page, garment: string) =>
  page.getByRole('region', { name: 'Measurements' }).getByRole('link', { name: new RegExp(`^${garment}`) })

test('add a family member and save shirt measurements', async ({ page }) => {
  const father = randomCustomer('E2E Father')
  await createCustomer(page, father)
  const son = `E2E Son ${father.nameToken}`
  await addMember(page, son)

  await garmentRow(page, 'Shirt').click()
  await expect(page.getByRole('heading', { name: 'Shirt' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Chest' }).fill('33')
  await page.getByRole('button', { name: '½' }).click()
  await page.getByRole('textbox', { name: 'Shoulder' }).fill('18')
  await page.getByRole('button', { name: 'Save measurements' }).click()

  await expect(page.getByRole('heading', { name: son })).toBeVisible()
  await expect(garmentRow(page, 'Shirt')).toContainText('Chest 33½')
  await expect(garmentRow(page, 'Shirt')).toContainText('Shoulder 18')

  // The father has his own measurements.
  await page.getByRole('link', { name: father.name, exact: true }).click()
  await expect(page.getByRole('heading', { name: father.name })).toBeVisible()
  await expect(garmentRow(page, 'Shirt')).toContainText('Not measured yet')
})

test('saving again keeps the earlier set in history', async ({ page }) => {
  const customer = randomCustomer('E2E History')
  await createCustomer(page, customer)

  await garmentRow(page, 'Pant').click()
  await page.getByRole('textbox', { name: 'Waist' }).fill('32')
  await page.getByRole('button', { name: 'Save measurements' }).click()
  await expect(garmentRow(page, 'Pant')).toContainText('Waist 32')

  await garmentRow(page, 'Pant').click()
  await expect(page.getByRole('textbox', { name: 'Waist' })).toHaveValue('32')
  await page.getByRole('textbox', { name: 'Waist' }).fill('33')
  await page.getByRole('button', { name: 'Save measurements' }).click()
  await expect(garmentRow(page, 'Pant')).toContainText('Waist 33')

  await garmentRow(page, 'Pant').click()
  await expect(page.getByRole('region', { name: 'History' })).toContainText('Waist 32')
})

test('move a family member to their own mobile', async ({ page }) => {
  const parent = randomCustomer('E2E Parent')
  await createCustomer(page, parent)
  const child = `E2E Child ${parent.nameToken}`
  await addMember(page, child)
  const own = randomCustomer('unused')

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Move to another mobile' }).click()
  await page.getByRole('textbox', { name: 'New mobile number' }).fill(own.mobile)
  await page.getByRole('button', { name: 'Move', exact: true }).click()

  await expect(page.getByRole('heading', { name: child })).toBeVisible()
  await expect(page.getByText(own.formatted).first()).toBeVisible()

  // Searching the parent's number no longer lists the child.
  await page.goto('/')
  await page.getByRole('searchbox', { name: 'Search customers' }).fill(parent.mobile)
  const results = page.getByRole('list', { name: 'Search results' })
  await expect(results.getByRole('link', { name: new RegExp(parent.name) })).toBeVisible()
  await expect(results.getByRole('link', { name: new RegExp(child) })).toHaveCount(0)
})
