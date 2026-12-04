import { expect, test } from '@playwright/test'

test.describe('logged out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('redirects to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login/)
  })

  test('wrong password shows a clear error', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(process.env.E2E_EMAIL!)
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByText('Wrong email or password')).toBeVisible()
  })
})

test('logged in owner lands on home with search', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByPlaceholder('Search mobile, name or slip no.')).toBeVisible()
})
