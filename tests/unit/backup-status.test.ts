import { backupStatus } from '@/lib/backup-status'

it.each([
  [null, 'never'],
  [{ ran_at: '2026-12-01T00:00:00Z', ok: true }, 'ok'],
  [{ ran_at: '2026-11-20T00:00:00Z', ok: true }, 'stale'],
  [{ ran_at: '2026-12-02T00:00:00Z', ok: false }, 'failed'],
] as const)('backupStatus %o', (last, s) => expect(backupStatus(last, new Date('2026-12-03T00:00:00Z'))).toBe(s))

it('is still ok at exactly 8 days', () =>
  expect(backupStatus({ ran_at: '2026-11-25T00:00:00Z', ok: true }, new Date('2026-12-03T00:00:00Z'))).toBe('ok'))
