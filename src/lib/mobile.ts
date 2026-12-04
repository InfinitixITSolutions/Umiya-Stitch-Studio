import { toAsciiDigits } from './digits'

/** Stored form of an Indian mobile number: 10 digits, starting with 6–9. */
export const MOBILE_PATTERN = /^[6-9]\d{9}$/

/**
 * "+91 98250 12345", "098250 12345", "0091-98250-12345" → "9825012345".
 * Returns null when the input is not a valid Indian mobile number.
 */
export function normalizeMobile(input: string): string | null {
  let d = toAsciiDigits(input).replace(/\D/g, '')
  if (d.length > 12 && d.startsWith('00')) d = d.replace(/^0+/, '') // 0091… international prefix
  if (d.length === 13 && d.startsWith('910')) d = d.slice(3) // +91 0…
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return MOBILE_PATTERN.test(d) ? d : null
}

/** "9825012345" → "98250 12345". */
export function formatMobile(m: string): string {
  return /^\d{10}$/.test(m) ? `${m.slice(0, 5)} ${m.slice(5)}` : m
}
