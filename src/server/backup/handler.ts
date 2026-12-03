import { timingSafeEqual } from 'node:crypto'
import { pickFilesToDelete } from '@/server/backup/prune'

export const KEEP_BACKUP_DATES = 12
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export type BackupFile = { name: string; mimeType: string; body: string | Uint8Array }

/** Everything the weekly backup touches, injected so the flow can be tested without Supabase or Drive. */
export type BackupDeps = {
  exportAll: () => Promise<{ json: string; xlsx: Uint8Array; counts: Record<string, number> }>
  upload: (files: BackupFile[]) => Promise<void>
  list: () => Promise<{ id: string; name: string }[]>
  remove: (id: string) => Promise<void>
  record: (run: { ok: boolean; file_name: string | null; error: string | null }) => Promise<void>
  /** Today as YYYY-MM-DD in shop time. */
  today: () => string
}

function authorized(req: Request, secret: string | undefined): boolean {
  if (!secret) return false
  const got = Buffer.from(req.headers.get('authorization') ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  return got.length === want.length && timingSafeEqual(got, want)
}

/** GET /api/cron/backup: export all tables, upload JSON + XLSX to Drive, keep the newest 12, record the run. */
export async function handleBackupRequest(req: Request, deps: BackupDeps, secret: string | undefined): Promise<Response> {
  if (!authorized(req, secret)) return Response.json({ ok: false }, { status: 401 })

  const base = `umiya-backup-${deps.today()}`
  try {
    const { json, xlsx, counts } = await deps.exportAll()
    await deps.upload([
      { name: `${base}.json`, mimeType: 'application/json', body: json },
      { name: `${base}.xlsx`, mimeType: XLSX_MIME, body: xlsx },
    ])
    const files = await deps.list()
    const toDelete = new Set(pickFilesToDelete(files.map((f) => f.name), KEEP_BACKUP_DATES))
    for (const f of files) if (toDelete.has(f.name)) await deps.remove(f.id)
    await deps.record({ ok: true, file_name: base, error: null })
    return Response.json({ ok: true, counts })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await deps.record({ ok: false, file_name: null, error: message }).catch(() => {})
    return Response.json({ ok: false, error: message }, { status: 500 })
  }
}
