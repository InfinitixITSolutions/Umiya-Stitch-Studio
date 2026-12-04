import { expect, test } from '@playwright/test'
import { randomCustomer } from './helpers'

test('add a customer from search, then find them by 4 digits and by name', async ({ page }) => {
  const { mobile, formatted, name, nameToken } = randomCustomer('E2E Maitray')
  const search = page.getByRole('searchbox', { name: 'Search customers' })

  await page.goto('/')
  await search.fill(`+91 ${mobile}`)
  await page.getByRole('link', { name: `Add new customer with ${formatted}` }).click()

  await expect(page).toHaveURL(new RegExp(`/customers/new\\?mobile=${mobile}`))
  await expect(page.getByRole('textbox', { name: 'Mobile', exact: true })).toHaveValue(formatted)
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
  await page.getByRole('button', { name: 'Save customer' }).click()

  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?person=[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText(formatted).first()).toBeVisible()

  await page.goto('/')
  await search.fill(mobile.slice(-4))
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible()

  await search.fill(`e2e maitray ${nameToken.toLowerCase()}`)
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible()
})

test('a mobile number that is already a customer opens that customer instead', async ({ page }) => {
  const { mobile, name } = randomCustomer('E2E Existing')

  await page.goto(`/customers/new?mobile=${mobile}`)
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
  await page.getByRole('button', { name: 'Save customer' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  await page.goto(`/customers/new?mobile=${mobile}`)
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Someone Else')
  await page.getByRole('button', { name: 'Save customer' }).click()
  await expect(page.getByText(`This number already belongs to ${name}.`)).toBeVisible()
  await page.getByRole('link', { name: 'Open' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
})

test.describe('logged out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('search API answers 401', async ({ request }) => {
    const response = await request.get('/api/search?q=98')
    expect(response.status()).toBe(401)
  })
})
