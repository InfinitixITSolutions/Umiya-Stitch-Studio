import { expect, test } from '@playwright/test'

// A read-only check of the deployed app, with the shop's real data: it never creates or changes
// anything. Run it with E2E_BASE_URL=https://… and the prod owner's login (docs/DEPLOY.md).
test.skip(!process.env.E2E_BASE_URL?.startsWith('https://'), 'Runs only against a deployed https URL')

// Starts logged out and logs in through the form, so no prod session is saved to disk.
test.use({ storageState: { cookies: [], origins: [] } })

// A first request can wake a cold server, so pages that load data get more time than the usual 10 s.
const FIRST_LOAD = { timeout: 30_000 }

test('the deployed app logs in and shows search, the next slip number and a recent backup', async ({ page }) => {
  const email = process.env.E2E_EMAIL
  const password = process.env.E2E_PASSWORD
  if (!email || !password) throw new Error('Set E2E_EMAIL and E2E_PASSWORD to the prod owner login')

  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(
    page.getByPlaceholder('Search mobile, name or slip no.'),
    'Home after log in (E2E_EMAIL and E2E_PASSWORD must be the prod owner login)',
  ).toBeVisible(FIRST_LOAD)

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('region', { name: 'Slip numbers' })).toContainText(/Next slip: #\d+/, FIRST_LOAD)
  const backup = page.getByRole('region', { name: 'Backup' })
  await expect(backup).toContainText('Last backup')
  // A failed backup, or none for over a week, shows in red and ends with "Tell Infinitix".
  await expect(backup).not.toContainText('Tell Infinitix')
})
