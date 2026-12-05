import { toAsciiDigits } from './digits'

const rupeeGroups = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** Paise → "₹1,250", "₹1,25,000", "₹1,250.50" (paise shown only when not zero). */
export function formatRupees(paise: number): string {
  const sign = paise < 0 ? '-' : ''
  const abs = Math.abs(Math.round(paise))
  const rupees = Math.floor(abs / 100)
  const rest = abs % 100
  const text = rupeeGroups.format(rupees) + (rest ? `.${String(rest).padStart(2, '0')}` : '')
  return `${sign}₹${text}`
}

/** "1,250.5" → 125050. Returns null for anything that is not a positive amount or zero. */
export function rupeesToPaise(input: string): number | null {
  const s = toAsciiDigits(input).replace(/[₹,\s]/g, '')
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(s)
  if (!m) return null
  const paise = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0)
  return Number.isSafeInteger(paise) ? paise : null
}

/** Paise → the text to put back in a money input: 125050 → "1250.50", 125000 → "1250". */
export function paiseToInput(paise: number | null): string {
  if (paise === null) return ''
  const rupees = Math.floor(paise / 100)
  const rest = paise % 100
  return rest ? `${rupees}.${String(rest).padStart(2, '0')}` : String(rupees)
}

/** An order whose rates are not filled in yet has a total of ₹0: the price is set later, once the measuring is done. */
export const isUnpriced = (totalPaise: number) => totalPaise === 0

export type Balance = { kind: 'due' | 'paid' | 'refund'; amountPaise: number }

/** What is left on an order: money still due, fully paid, or a refund owed to the customer. */
export function balanceLabel(totalPaise: number, paidPaise: number): Balance {
  const diff = totalPaise - paidPaise
  if (diff > 0) return { kind: 'due', amountPaise: diff }
  if (diff < 0) return { kind: 'refund', amountPaise: -diff }
  return { kind: 'paid', amountPaise: 0 }
}
