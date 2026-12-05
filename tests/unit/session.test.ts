// @vitest-environment node
import { SESSION_MAX_AGE, signSession, verifySession } from '@/lib/session'

beforeAll(() => {
  process.env.AUTH_SECRET = 'a'.repeat(64)
})

const NOW = Date.UTC(2026, 11, 5)

it('accepts a cookie it signed', async () => {
  const token = await signSession('user-1', NOW)
  expect(await verifySession(token, NOW + 1000)).toEqual({ sub: 'user-1', iat: NOW / 1000 })
})

it('rejects a missing, malformed or altered cookie', async () => {
  const token = await signSession('user-1', NOW)
  const [payload, signature] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ sub: 'someone-else', iat: NOW / 1000, exp: NOW / 1000 + SESSION_MAX_AGE })).toString('base64url')

  expect(await verifySession(undefined, NOW)).toBeNull()
  expect(await verifySession('', NOW)).toBeNull()
  expect(await verifySession('not-a-token', NOW)).toBeNull()
  expect(await verifySession(`${payload}.${signature}.x`, NOW)).toBeNull()
  expect(await verifySession(`${forged}.${signature}`, NOW)).toBeNull()
  expect(await verifySession(`${payload}.${signature.slice(1)}A`, NOW)).toBeNull()
})

it('rejects an expired cookie', async () => {
  const token = await signSession('user-1', NOW)
  expect(await verifySession(token, NOW + (SESSION_MAX_AGE - 5) * 1000)).not.toBeNull()
  expect(await verifySession(token, NOW + (SESSION_MAX_AGE + 5) * 1000)).toBeNull()
})

it('rejects a cookie signed with another secret', async () => {
  const token = await signSession('user-1', NOW)
  process.env.AUTH_SECRET = 'b'.repeat(64)
  expect(await verifySession(token, NOW)).toBeNull()
  process.env.AUTH_SECRET = 'a'.repeat(64)
})

it('refuses to run without a long enough secret', async () => {
  process.env.AUTH_SECRET = 'short'
  await expect(signSession('user-1', NOW)).rejects.toThrow(/AUTH_SECRET/)
  process.env.AUTH_SECRET = 'a'.repeat(64)
})
