export type BackupStatus = 'ok' | 'stale' | 'failed' | 'never'

const STALE_AFTER_MS = 8 * 24 * 60 * 60 * 1000

/** Colour of the "Last backup" line in Settings: green only for a recent good run. */
export function backupStatus(last: { ran_at: string; ok: boolean } | null, now: Date): BackupStatus {
  if (!last) return 'never'
  if (!last.ok) return 'failed'
  return now.getTime() - new Date(last.ran_at).getTime() > STALE_AFTER_MS ? 'stale' : 'ok'
}
