import { handleBackupRequest, type BackupDeps } from '@/server/backup/run'
import type { DB } from '@/server/db'
import { getShopSettings } from '@/server/settings'
import { withUser, type Q } from './helpers'

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'test-cron-secret')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

/** Runs the weekly job with its row going to the test transaction, then reads what Settings shows. */
async function lastBackupAfter(q: Q, over: Partial<BackupDeps>) {
  const request = new Request('http://localhost/api/cron/backup', { headers: { authorization: 'Bearer test-cron-secret' } })
  await handleBackupRequest(request, {
    exportJson: async () => ({ json: '{}', counts: {} }),
    exportSheet: async () => Buffer.from('xlsx'),
    upload: async () => {},
    list: async () => [],
    deleteFile: async () => {},
    record: async (run) => void (await q('insert into backup_runs (ok, file_name, error) values ($1, $2, $3)', [run.ok, run.file_name, run.error])),
    ...over,
  })

  // The test has one connection, so the page's queries wait for each other.
  let queue: Promise<unknown> = Promise.resolve()
  const query = (sql: string, params?: unknown[]) => (queue = queue.then(() => q(sql, params)))
  const db = { userId: null, query, rpc: async () => ({ data: 1, error: null }) } as unknown as DB
  return (await getShopSettings(db)).lastBackup
}

const failing = (reason: string) => async () => {
  throw new Error(reason)
}

it.each<[string, Partial<BackupDeps>, { ok: boolean; excelSaved: boolean }]>([
  ['everything worked', {}, { ok: true, excelSaved: true }],
  ['the Excel failed', { exportSheet: failing('bad measurement') }, { ok: true, excelSaved: false }],
  ['the Excel failed and old backups stayed', { exportSheet: failing('bad measurement'), list: failing('list failed') }, { ok: true, excelSaved: false }],
  // Not the owner's problem: this week's files are both in Drive.
  ['only old backups stayed', { list: failing('list failed') }, { ok: true, excelSaved: true }],
  ['the backup failed', { exportJson: failing('database is down') }, { ok: false, excelSaved: false }],
])('Settings knows about the Excel when %s', async (_, over, expected) => {
  await withUser({ member: true }, async (q) => {
    expect(await lastBackupAfter(q, over)).toEqual({ ran_at: expect.anything(), ...expected })
  })
})
