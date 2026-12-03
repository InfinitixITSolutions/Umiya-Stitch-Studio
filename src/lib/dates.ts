import { differenceInCalendarDays, format, parseISO } from 'date-fns'

/** "2026-12-10" -> "Thu, 10 Dec" */
export function formatDay(isoDate: string): string {
  return format(parseISO(isoDate), 'EEE, d MMM')
}

export type DeliveryTone = 'overdue' | 'today' | 'soon' | 'later'

export function deliveryTone(deliveryIso: string, todayIso: string): DeliveryTone {
  const days = differenceInCalendarDays(parseISO(deliveryIso), parseISO(todayIso))
  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  return days <= 2 ? 'soon' : 'later'
}
