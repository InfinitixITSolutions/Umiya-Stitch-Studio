// @vitest-environment node
import { hashPassword, UNKNOWN_USER_HASH, verifyPassword } from '@/server/password'

it('accepts the right password and rejects a wrong one', async () => {
  const hash = await hashPassword('correct horse')
  expect(hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
  expect(await verifyPassword('correct horse', hash)).toBe(true)
  expect(await verifyPassword('correct horse ', hash)).toBe(false)
  expect(await verifyPassword('', hash)).toBe(false)
})

it('salts: the same password hashes differently each time', async () => {
  expect(await hashPassword('same')).not.toBe(await hashPassword('same'))
})

it('rejects a hash it cannot read, and the placeholder for unknown emails', async () => {
  expect(await verifyPassword('x', 'plain-text')).toBe(false)
  expect(await verifyPassword('x', 'bcrypt$aa$bb')).toBe(false)
  expect(await verifyPassword('x', UNKNOWN_USER_HASH)).toBe(false)
})
