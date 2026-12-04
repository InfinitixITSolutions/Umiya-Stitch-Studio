import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { chromium, type FullConfig } from '@playwright/test'

export const OWNER_STATE = 'tests/e2e/.auth/owner.json'

/** Logs in once as the owner and saves the session for every test that uses it. */
export default async function globalSetup(config: FullConfig) {
  const email = process.env.E2E_EMAIL
  const password = process.env.E2E_PASSWORD
  if (!email || !password) throw new Error('Set E2E_EMAIL and E2E_PASSWORD in .env.test.local')

  const { baseURL, channel } = config.projects[0].use
  const browser = await chromium.launch(channel ? { channel } : {})
  const page = await browser.newPage({ baseURL })
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 60_000 })

  mkdirSync(dirname(OWNER_STATE), { recursive: true })
  await page.context().storageState({ path: OWNER_STATE })
  await browser.close()
}
