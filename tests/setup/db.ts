import { config } from 'dotenv'

// DB tests talk to the dev database named in .env.test.local (never prod).
config({ path: '.env.test.local', quiet: true })

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is missing. Copy .env.example to .env.test.local and fill it in.')
}
