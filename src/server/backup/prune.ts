const BACKUP_NAME = /^umiya-backup-(\d{4}-\d{2}-\d{2})\.(json|xlsx)$/

/** Backup files to delete so only the newest `keepDates` backup dates remain. Other files are never touched. */
export function pickFilesToDelete(names: string[], keepDates: number): string[] {
  const dateOf = (name: string) => BACKUP_NAME.exec(name)?.[1]
  const dates = [...new Set(names.map(dateOf).filter((d): d is string => !!d))].sort().reverse()
  const keep = new Set(dates.slice(0, keepDates))
  return names.filter((n) => {
    const d = dateOf(n)
    return d !== undefined && !keep.has(d)
  })
}
