import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'

/** The shop works on India time, whatever time zone the server runs in. */
export const SHOP_TIME_ZONE = 'Asia/Kolkata'

const isoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today's date in the shop, as "YYYY-MM-DD". */
export function todayIso(now: Date = new Date()): string {
  return isoDateFormatter.format(now)
}

/** The shop-local date of a timestamp, as "YYYY-MM-DD". */
export function shopDateOf(timestamp: string | Date): string {
  return isoDateFormatter.format(typeof timestamp === 'string' ? new Date(timestamp) : timestamp)
}

/** "2026-12-10" → "Thu, 10 Dec". */
export function formatDay(isoDate: string): string {
  return format(parseISO(isoDate), 'EEE, d MMM')
}

/** "2026-12-10" → "Thu, 10 Dec 2026", for the printed slip. */
export function formatFullDay(isoDate: string): string {
  return format(parseISO(isoDate), 'EEE, d MMM yyyy')
}

/** "2026-12-05" → "5 Dec 2026", for the spreadsheet. */
export function formatDate(isoDate: string): string {
  return format(parseISO(isoDate), 'd MMM yyyy')
}

/** "2026-12-10" → "10 Dec", or "10 Dec 2025" when not in the current year. */
export function formatShortDate(isoDate: string, todayIsoDate: string = todayIso()): string {
  const sameYear = isoDate.slice(0, 4) === todayIsoDate.slice(0, 4)
  return format(parseISO(isoDate), sameYear ? 'd MMM' : 'd MMM yyyy')
}

export function addDaysIso(isoDate: string, days: number): string {
  return format(addDays(parseISO(isoDate), days), 'yyyy-MM-dd')
}

export type DeliveryTone = 'overdue' | 'today' | 'soon' | 'later'

/** How urgent a delivery date is: past, today, within 2 days, or later. */
export function deliveryTone(deliveryIso: string, todayIsoDate: string): DeliveryTone {
  const diff = differenceInCalendarDays(parseISO(deliveryIso), parseISO(todayIsoDate))
  if (diff < 0) return 'overdue'
  if (diff === 0) return 'today'
  if (diff <= 2) return 'soon'
  return 'later'
}

/** "today", "tomorrow", "in 7 days", "2 days ago": how far a date is from today. */
export function relativeDay(isoDate: string, todayIsoDate: string): string {
  const days = differenceInCalendarDays(parseISO(isoDate), parseISO(todayIsoDate))
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  return days > 0 ? `in ${days} days` : `${-days} days ago`
}
