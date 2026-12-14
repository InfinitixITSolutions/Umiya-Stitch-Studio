import { expect, test } from '@playwright/test'
import { createCustomer, randomCustomer } from './helpers'

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

test('an order can be booked without a rate: the price is set later', async ({ page }) => {
  const customer = randomCustomer('E2E NoRate')
  await createCustomer(page, customer)

  await page.getByRole('link', { name: `New order for ${customer.name}` }).click()
  await page.getByRole('button', { name: 'Shirt', exact: true }).click()
  await expect(page.getByLabel('Order total')).toHaveText('Not set yet')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: '+7 days' }).click()
  await page.getByRole('button', { name: 'Save order' }).click()

  await expect(page.getByRole('heading', { name: /^Slip #\d+$/ })).toBeVisible()
  await expect(page.getByText('Amount not set').first()).toBeVisible()
})

test('upload a logo in Settings, then remove it', async ({ page }) => {
  await page.goto('/settings')
  // Wait for the page to finish loading, so the file chooser is wired up.
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Choose logo picture').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(page.getByAltText('Shop logo')).toBeVisible()

  await page.reload()
  await expect(page.getByAltText('Shop logo')).toBeVisible()

  // The same picture is the mark in the top bar and the browser/phone icon, for everyone (the login page too).
  const served = await page.request.get('/logo.png')
  expect(served.headers()['content-type']).toBe('image/png')
  expect((await served.body()).length).toBeGreaterThan(0)
  await expect(page.locator('header img[src="/logo.png"]').first()).toBeAttached()
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /\/logo\.png/)

  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('No logo yet')).toBeVisible()
  // Without a logo, the original red U is served instead.
  const fallback = await page.request.get('/logo.png')
  expect(fallback.url()).toContain('/icons/icon-512.png')
})
