import { toAsciiDigits } from './digits'

export type ClassifiedQuery = { kind: 'digits' | 'text' | 'empty'; value: string }

/**
 * Decides how a search box entry is matched.
 * Digits (with spaces, "+" or "-") search mobile numbers and slip numbers;
 * anything else searches names.
 */
export function classifyQuery(raw: string): ClassifiedQuery {
  const s = toAsciiDigits(raw).trim().replace(/\s+/g, ' ')
  if (!s) return { kind: 'empty', value: '' }

  if (/^[\d\s+-]+$/.test(s)) {
    let d = (s.startsWith('+91') ? s.slice(3) : s).replace(/\D/g, '')
    // A full number typed with the trunk 0 or the country code still matches the stored 10 digits.
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
    else if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
    return d ? { kind: 'digits', value: d } : { kind: 'empty', value: '' }
  }

  return { kind: 'text', value: s }
}
