import 'server-only'

/** "umiya-backup-2026-12-07.json" or ".xlsx": what the weekly job names its files. */
const BACKUP_NAME = /^umiya-backup-(\d{4}-\d{2}-\d{2})\.(?:json|xlsx)$/

const dateOf = (name: string) => BACKUP_NAME.exec(name)?.[1]

/** The weekly job's two files for one shop date. */
export function backupFileNames(date: string): { json: string; xlsx: string } {
  return { json: `umiya-backup-${date}.json`, xlsx: `umiya-backup-${date}.xlsx` }
}

/**
 * Backup files older than the newest `keepDates` dates, to delete. Anything not named like a
 * backup (a note, a copy someone made) is never picked.
 */
export function pickFilesToDelete(names: string[], keepDates: number): string[] {
  const dates = [...new Set(names.flatMap((name) => dateOf(name) ?? []))].sort().reverse()
  const keep = new Set(dates.slice(0, Math.max(keepDates, 0)))
  return names.filter((name) => {
    const date = dateOf(name)
    return date !== undefined && !keep.has(date)
  })
}
