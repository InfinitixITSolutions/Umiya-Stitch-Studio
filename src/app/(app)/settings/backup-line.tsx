import { backupStatus } from '@/lib/backup-status'
import { formatDay, shopDateOf } from '@/lib/dates'

type Run = { ran_at: string; ok: boolean; excelSaved: boolean }

const day = (run: Run) => formatDay(shopDateOf(run.ran_at))

/**
 * When the weekly backup to Google Drive last ran: green when it is recent, red when it
 * failed, is more than 8 days old or never ran, so a stopped backup does not go unseen. A backup
 * without its Excel stays green, since the data is safe, and says so.
 */
export function BackupLine({ last, lastGood, now }: { last: Run | null; lastGood: Run | null; now: Date }) {
  const { good, headline, detail } = describe(last, lastGood, now)

  return (
    <div className="grid gap-0.5 rounded-xl border bg-card px-4 py-3">
      <p className={good ? 'font-semibold text-green-700' : 'font-semibold text-destructive'}>{headline}</p>
      <p className="text-sm text-muted-foreground">{detail}</p>
    </div>
  )
}

function describe(last: Run | null, lastGood: Run | null, now: Date): { good: boolean; headline: string; detail: string } {
  const status = backupStatus(last, now)
  if (status === 'never' || !last) {
    return { good: false, headline: 'No backup yet', detail: 'The weekly backup to Google Drive has not run yet.' }
  }
  if (status === 'failed') {
    const before = lastGood ? `Last good backup: ${day(lastGood)}.` : 'No backup has worked yet.'
    return { good: false, headline: `The backup on ${day(last)} failed`, detail: `${before} Tell Infinitix.` }
  }
  if (status === 'stale') {
    return {
      good: false,
      headline: `Last backup: ${day(last)}`,
      detail: 'The weekly backup has not run for over a week. Tell Infinitix.',
    }
  }
  return {
    good: true,
    headline: `Last backup: ${day(last)}`,
    detail: last.excelSaved
      ? 'A copy of all the data goes to Google Drive every week.'
      : 'The data is safe in Google Drive, but the Excel was not saved. Tell Infinitix.',
  }
}
