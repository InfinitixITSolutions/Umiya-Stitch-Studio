import { backupStatus } from '@/lib/backup-status'

const now = new Date('2026-12-03T00:00:00Z')

it.each([
  [null, 'never'],
  [{ ran_at: '2026-12-01T00:00:00Z', ok: true }, 'ok'],
  [{ ran_at: '2026-11-20T00:00:00Z', ok: true }, 'stale'],
  [{ ran_at: '2026-12-02T00:00:00Z', ok: false }, 'failed'],
  // "Stale" is older than 8 days: exactly 8 days is still fine.
  [{ ran_at: '2026-11-25T00:00:00Z', ok: true }, 'ok'],
  [{ ran_at: '2026-11-24T23:00:00Z', ok: true }, 'stale'],
] as const)('backupStatus %o', (last, status) => {
  expect(backupStatus(last, now)).toBe(status)
})
