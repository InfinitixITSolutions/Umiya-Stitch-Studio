import { defineConfig, devices } from '@playwright/test'
import { config as loadEnv } from 'dotenv'

// E2E runs against the dev project named in .env.test.local (never prod, except the read-only smoke test).
loadEnv({ path: '.env.test.local', quiet: true })

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

export default defineConfig({
  testDir: 'tests/e2e',
  // One owner session and one shared dev database: run tests one after another.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL,
    storageState: 'tests/e2e/.auth/owner.json',
    trace: 'retain-on-failure',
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
