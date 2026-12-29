// @vitest-environment node
import { handleBackupRequest, XLSX_MIME, type BackupDeps } from '@/server/backup/run'

const SECRET = 'test-cron-secret'
const cron = (authorization?: string) =>
  new Request('http://localhost/api/cron/backup', { headers: authorization ? { authorization } : {} })

function stubs(over: Partial<BackupDeps> = {}) {
  return {
    exportJson: vi.fn(async () => ({ json: '{"tables":{}}', counts: { accounts: 2, orders: 5 } })),
    exportSheet: vi.fn(async () => Buffer.from('xlsx')),
    upload: vi.fn(async () => {}),
    list: vi.fn(async () => [] as { id: string; name: string }[]),
    deleteFile: vi.fn(async () => {}),
    record: vi.fn(async () => {}),
    today: () => '2026-12-07',
    ...over,
  } satisfies BackupDeps
}

const JSON_FILE = { name: 'umiya-backup-2026-12-07.json', mimeType: 'application/json', body: '{"tables":{}}' }
const XLSX_FILE = { name: 'umiya-backup-2026-12-07.xlsx', mimeType: XLSX_MIME, body: Buffer.from('xlsx') }

beforeEach(() => vi.stubEnv('CRON_SECRET', SECRET))
afterEach(() => vi.unstubAllEnvs())

it('cron route rejects calls without the secret', async () => {
  const deps = stubs()
  for (const request of [cron(), cron('Bearer wrong'), cron(SECRET), cron(`Bearer ${SECRET}x`)]) {
    const response = await handleBackupRequest(request, deps)
    expect(response.status).toBe(401)
  }
  expect(deps.exportJson).not.toHaveBeenCalled()
  expect(deps.upload).not.toHaveBeenCalled()
  expect(deps.record).not.toHaveBeenCalled()
})

it('rejects every call while no secret is set', async () => {
  vi.stubEnv('CRON_SECRET', '')
  const deps = stubs()
  expect((await handleBackupRequest(cron('Bearer '), deps)).status).toBe(401)
  expect((await handleBackupRequest(cron('Bearer undefined'), deps)).status).toBe(401)
  expect(deps.exportJson).not.toHaveBeenCalled()
})

it('uploads both files, removes backups past the newest 12 dates, and records the run', async () => {
  // 12 earlier dates (September to November) plus today's make 13: only the oldest date goes.
  const dates = Array.from({ length: 12 }, (_, i) => `2026-${String(9 + Math.floor(i / 4)).padStart(2, '0')}-${10 + (i % 4)}`)
  const files = [...dates, '2026-12-07'].flatMap((date) => [
    { id: `${date}-json`, name: `umiya-backup-${date}.json` },
    { id: `${date}-xlsx`, name: `umiya-backup-${date}.xlsx` },
  ])
  const deleteFile = vi.fn<(id: string) => Promise<void>>(async () => {})
  const upload = vi.fn<BackupDeps['upload']>(async () => {})
  const deps = stubs({ list: vi.fn(async () => [...files, { id: 'notes', name: 'notes.txt' }]), deleteFile, upload })

  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true, counts: { accounts: 2, orders: 5 } })
  expect(upload.mock.calls).toEqual([[[JSON_FILE]], [[XLSX_FILE]]])
  expect(deleteFile.mock.calls).toEqual([['2026-09-10-json'], ['2026-09-10-xlsx']])
  expect(deps.record).toHaveBeenCalledWith({ ok: true, file_name: 'umiya-backup-2026-12-07.json', error: null })
})

it('records a failed run', async () => {
  const deps = stubs({
    upload: vi.fn(async () => {
      throw new Error('Drive said no')
    }),
  })

  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)

  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ ok: false, error: 'Drive said no' })
  expect(deps.record).toHaveBeenCalledWith({ ok: false, file_name: null, error: 'Drive said no' })
  expect(deps.exportSheet).not.toHaveBeenCalled()
  // Nothing old is removed when the new backup did not make it.
  expect(deps.list).not.toHaveBeenCalled()
  expect(deps.deleteFile).not.toHaveBeenCalled()
})

it('counts the backup as made when only removing old ones failed', async () => {
  const deps = stubs({
    list: vi.fn(async () => {
      throw new Error('list failed')
    }),
  })

  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)

  expect(response.status).toBe(200)
  expect(deps.record).toHaveBeenCalledWith({
    ok: true,
    file_name: 'umiya-backup-2026-12-07.json',
    error: 'Old backups were not removed: list failed',
  })
})

it('still answers when the run cannot be recorded', async () => {
  const deps = stubs({
    exportJson: vi.fn(async () => {
      throw new Error('database is down')
    }),
    record: vi.fn(async () => {
      throw new Error('database is down')
    }),
  })
  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)
  expect(response.status).toBe(500)
})

it('has the JSON in Drive before it starts on the Excel', async () => {
  const steps: string[] = []
  const deps = stubs({
    upload: vi.fn<BackupDeps['upload']>(async (files) => void steps.push(...files.map((file) => file.name))),
    exportSheet: vi.fn(async () => (steps.push('make the Excel'), Buffer.from('xlsx'))),
  })
  await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)
  expect(steps).toEqual([JSON_FILE.name, 'make the Excel', XLSX_FILE.name])
})

it('counts the backup as made when the Excel could not be made, and says why', async () => {
  const upload = vi.fn<BackupDeps['upload']>(async () => {})
  const deps = stubs({
    upload,
    exportSheet: vi.fn(async () => {
      throw new Error('bad measurement')
    }),
  })

  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true, counts: { accounts: 2, orders: 5 } })
  expect(upload.mock.calls).toEqual([[[JSON_FILE]]])
  expect(deps.record).toHaveBeenCalledWith({ ok: true, file_name: JSON_FILE.name, error: 'The Excel was not saved: bad measurement' })
  // The new backup is in Drive, so old ones are still looked at.
  expect(deps.list).toHaveBeenCalled()
})

it('counts the backup as made when only the Excel did not upload', async () => {
  const deps = stubs({
    upload: vi.fn<BackupDeps['upload']>(async ([file]) => {
      if (file.mimeType === XLSX_MIME) throw new Error('Drive said no')
    }),
  })
  const response = await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)
  expect(response.status).toBe(200)
  expect(deps.record).toHaveBeenCalledWith({ ok: true, file_name: JSON_FILE.name, error: 'The Excel was not saved: Drive said no' })
})

it('keeps both notes when the Excel failed and old backups were not removed', async () => {
  const fail = (reason: string) =>
    vi.fn(async () => {
      throw new Error(reason)
    })
  const deps = stubs({ exportSheet: fail('bad measurement'), list: fail('list failed') })
  await handleBackupRequest(cron(`Bearer ${SECRET}`), deps)
  expect(deps.record).toHaveBeenCalledWith({
    ok: true,
    file_name: JSON_FILE.name,
    error: 'The Excel was not saved: bad measurement; Old backups were not removed: list failed',
  })
})
