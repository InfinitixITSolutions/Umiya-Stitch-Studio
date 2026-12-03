/** All money is integer paise. Display follows en-IN grouping: ₹1,25,000. */
const grouping = new Intl.NumberFormat('en-IN')

export function formatRupees(paise: number): string {
  const sign = paise < 0 ? '-' : ''
  const abs = Math.abs(Math.round(paise))
  const rupees = grouping.format(Math.floor(abs / 100))
  const rest = abs % 100
  return `${sign}₹${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`
}

export function rupeesToPaise(input: string): number | null {
  const text = input.replace(/[,\s₹]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  return Math.round(Number(text) * 100)
}

export type Balance = { kind: 'due' | 'paid' | 'refund'; amountPaise: number }

export function balanceLabel(totalPaise: number, paidPaise: number): Balance {
  const diff = totalPaise - paidPaise
  if (diff > 0) return { kind: 'due', amountPaise: diff }
  if (diff < 0) return { kind: 'refund', amountPaise: -diff }
  return { kind: 'paid', amountPaise: 0 }
}
