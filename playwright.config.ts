import { defineConfig, devices } from '@playwright/test'
import { config as loadEnv } from 'dotenv'

// E2E runs against the dev project named in .env.test.local (never prod, except the read-only smoke test).
loadEnv({ path: '.env.test.local', quiet: true })

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000'
// An https URL is a deployed app with the shop's real data, so only the read-only smoke test runs there.
// It logs in by itself: no owner session is saved to disk, and no trace keeps the typed password.
const deployed = baseURL.startsWith('https://')

export default defineConfig({
  testDir: 'tests/e2e',
  ...(deployed ? { testMatch: '**/smoke-prod.spec.ts' } : { globalSetup: './tests/e2e/global-setup.ts' }),
  // One owner session and one shared dev database: run tests one after another.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL,
    storageState: deployed ? undefined : 'tests/e2e/.auth/owner.json',
    trace: deployed ? 'off' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: {
        ...devices['Pixel 7'],
        // Optional: E2E_BROWSER_CHANNEL=chrome uses the installed Chrome instead of Playwright's Chromium.
        ...(process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {}),
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run dev',
        url: 'http://localhost:3000',
        reuseExistingServer: true,
        timeout: 180_000,
      },
})
