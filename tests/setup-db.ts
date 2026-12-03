import { config } from 'dotenv'

config({ path: '.env.test.local' })

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is missing: copy .env.example to .env.test.local and fill the dev Supabase values')
}
