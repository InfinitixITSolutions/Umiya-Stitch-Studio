export type BackupStatus = 'ok' | 'stale' | 'failed' | 'never'

/** How the note of a run starts when the JSON is in Drive but the Excel is not. */
export const EXCEL_NOT_SAVED = 'The Excel was not saved:'

/** The backup runs weekly: a last backup older than this means a run was missed. */
const STALE_AFTER_MS = 8 * 24 * 60 * 60 * 1000

/** How the latest backup run went: ok, stale (older than 8 days), failed, or none yet. */
export function backupStatus(last: { ran_at: string; ok: boolean } | null, now: Date): BackupStatus {
  if (!last) return 'never'
  if (!last.ok) return 'failed'
  return now.getTime() - Date.parse(last.ran_at) > STALE_AFTER_MS ? 'stale' : 'ok'
}
