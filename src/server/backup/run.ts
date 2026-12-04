import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { todayIso } from '@/lib/dates'
import { backupFileNames, pickFilesToDelete } from './prune'

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Weekly backups kept in Drive: about three months. */
export const KEEP_DATES = 12

export type BackupFile = { name: string; mimeType: string; body: Buffer | string }
export type BackupRun = { ok: boolean; file_name: string | null; error: string | null }

/** What a backup run needs, passed in so tests can stand in for the database and Drive. */
export type BackupDeps = {
  exportAll: () => Promise<{ json: string; xlsx: Buffer; counts: Record<string, number> }>
  upload: (files: BackupFile[]) => Promise<void>
  list: () => Promise<{ id: string; name: string }[]>
  deleteFile: (id: string) => Promise<void>
  /** Adds a backup_runs row, which Settings shows as the last backup. */
  record: (run: BackupRun) => Promise<void>
  /** The shop's date, for the file names. */
  today?: () => string
}

/** Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". Nothing gets in while no secret is set. */
function fromCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('Backup refused: CRON_SECRET is not set')
    return false
  }
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 1000)

/**
 * GET /api/cron/backup: exports every table, uploads the JSON and the spreadsheet to Drive,
 * removes backups past the newest 12 dates, and records how it went. A run that fails is
 * recorded too, so Settings shows the backup in red.
 */
export async function handleBackupRequest(request: Request, deps: BackupDeps): Promise<Response> {
  if (!fromCron(request)) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const names = backupFileNames((deps.today ?? todayIso)())
  let counts: Record<string, number>
  try {
    const exported = await deps.exportAll()
    counts = exported.counts
    await deps.upload([
      { name: names.json, mimeType: 'application/json', body: exported.json },
      { name: names.xlsx, mimeType: XLSX_MIME, body: exported.xlsx },
    ])
  } catch (error) {
    const message = messageOf(error)
    console.error('Backup failed:', message)
    await deps.record({ ok: false, file_name: null, error: message }).catch((recordError: unknown) => {
      console.error('Could not record the failed backup:', messageOf(recordError))
    })
    return Response.json({ ok: false, error: message }, { status: 500 })
  }

  // Old backups go only once the new one is safely in Drive. If that fails, the backup still
  // counts as made; the note says why old ones are still there.
  let note: string | null = null
  try {
    const files = await deps.list()
    const doomed = new Set(pickFilesToDelete(files.map((file) => file.name), KEEP_DATES))
    for (const file of files) if (doomed.has(file.name)) await deps.deleteFile(file.id)
  } catch (error) {
    note = `Old backups were not removed: ${messageOf(error)}`
    console.error(note)
  }

  try {
    await deps.record({ ok: true, file_name: names.json, error: note })
  } catch (error) {
    console.error('Could not record the backup:', messageOf(error))
  }
  return Response.json({ ok: true, counts })
}
