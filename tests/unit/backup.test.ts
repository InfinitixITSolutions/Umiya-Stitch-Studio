import { pickFilesToDelete } from '@/server/backup/prune'
import { handleBackupRequest, type BackupDeps } from '@/server/backup/handler'

it('keeps the newest 12 backup dates', () => {
  const names = Array.from({ length: 14 }, (_, i) => `2026-0${1 + Math.floor(i / 9)}-${String((i % 9) + 10)}`)
    .flatMap((d) => [`umiya-backup-${d}.json`, `umiya-backup-${d}.xlsx`])
  const del = pickFilesToDelete(names, 12)
  expect(del).toHaveLength(4)
  expect(del.every((n) => n.includes('2026-01-10') || n.includes('2026-01-11'))).toBe(true)
})

it('ignores files that are not backups', () => {
  const names = ['notes.txt', 'umiya-backup-2026-01-10.json']
  expect(pickFilesToDelete(names, 0)).toEqual(['umiya-backup-2026-01-10.json'])
})

function fakeDeps(over: Partial<BackupDeps> = {}): BackupDeps {
  return {
    exportAll: vi.fn().mockResolvedValue({ json: '{}', xlsx: new Uint8Array([1]), counts: { orders: 3 } }),
    upload: vi.fn().mockResolvedValue(undefined),
    list: vi.fn().mockResolvedValue([]),
    remove: vi.fn().mockResolvedValue(undefined),
    record: vi.fn().mockResolvedValue(undefined),
    today: () => '2026-12-07',
    ...over,
  }
}
const req = (auth?: string) =>
  new Request('https://x/api/cron/backup', { headers: auth ? { authorization: auth } : {} })

it('cron route rejects calls without the secret', async () => {
  const deps = fakeDeps()
  expect((await handleBackupRequest(req(), deps, 's3cret')).status).toBe(401)
  expect((await handleBackupRequest(req('Bearer wrong'), deps, 's3cret')).status).toBe(401)
  expect(deps.exportAll).not.toHaveBeenCalled()
})

it('rejects everything when no secret is configured', async () => {
  const deps = fakeDeps()
  expect((await handleBackupRequest(req('Bearer undefined'), deps, undefined)).status).toBe(401)
  expect((await handleBackupRequest(req('Bearer '), deps, '')).status).toBe(401)
  expect(deps.exportAll).not.toHaveBeenCalled()
})

it('uploads both files, prunes old ones and records success', async () => {
  const old = Array.from({ length: 12 }, (_, i) => `2026-0${1 + Math.floor(i / 9)}-${String((i % 9) + 10)}`)
    .flatMap((d) => [`umiya-backup-${d}.json`, `umiya-backup-${d}.xlsx`])
  const deps = fakeDeps({
    list: vi.fn().mockResolvedValue([...old, 'umiya-backup-2026-12-07.json', 'umiya-backup-2026-12-07.xlsx'].map((name, i) => ({ id: `id${i}`, name }))),
  })
  const res = await handleBackupRequest(req('Bearer s3cret'), deps, 's3cret')
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ ok: true, counts: { orders: 3 } })
  const uploaded = (deps.upload as ReturnType<typeof vi.fn>).mock.calls[0][0].map((f: { name: string }) => f.name)
  expect(uploaded).toEqual(['umiya-backup-2026-12-07.json', 'umiya-backup-2026-12-07.xlsx'])
  expect((deps.remove as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(['id0', 'id1'])
  expect(deps.record).toHaveBeenCalledWith({ ok: true, file_name: 'umiya-backup-2026-12-07', error: null })
})

it('records a failed run', async () => {
  const deps = fakeDeps({ upload: vi.fn().mockRejectedValue(new Error('Drive quota exceeded')) })
  const res = await handleBackupRequest(req('Bearer s3cret'), deps, 's3cret')
  expect(res.status).toBe(500)
  expect(deps.record).toHaveBeenCalledWith({ ok: false, file_name: null, error: 'Drive quota exceeded' })
})
