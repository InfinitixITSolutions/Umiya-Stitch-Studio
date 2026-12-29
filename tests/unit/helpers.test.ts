import { normalizeMobile, formatMobile } from '@/lib/mobile'
import { formatRupees, rupeesToPaise, balanceLabel } from '@/lib/money'
import { classifyQuery } from '@/lib/query'
import { formatDate, formatDay, deliveryTone, relativeDay } from '@/lib/dates'

it.each([
  ['9825012345', '9825012345'], ['+91 98250 12345', '9825012345'],
  ['09825012345', '9825012345'], ['919825012345', '9825012345'],
  ['98250-12345', '9825012345'], ['12345', null], ['5825012345', null],
])('normalizeMobile(%s)', (i, o) => expect(normalizeMobile(i)).toBe(o))
it('formatMobile', () => expect(formatMobile('9825012345')).toBe('98250 12345'))

it.each([[125000, '₹1,250'], [125050, '₹1,250.50'], [12500000, '₹1,25,000'], [0, '₹0']])(
  'formatRupees(%i)', (p, s) => expect(formatRupees(p)).toBe(s))
it.each([['1250', 125000], ['1,250.5', 125050], ['abc', null], ['-5', null], ['', null]])(
  'rupeesToPaise(%s)', (s, p) => expect(rupeesToPaise(s)).toBe(p))
it('balanceLabel', () => {
  expect(balanceLabel(100000, 40000)).toEqual({ kind: 'due', amountPaise: 60000 })
  expect(balanceLabel(100000, 100000)).toEqual({ kind: 'paid', amountPaise: 0 })
  expect(balanceLabel(100000, 120000)).toEqual({ kind: 'refund', amountPaise: 20000 })
})

it.each([
  ['98250', { kind: 'digits', value: '98250' }],
  ['+91 98250', { kind: 'digits', value: '98250' }],
  [' 1745 ', { kind: 'digits', value: '1745' }],
  ['Mait', { kind: 'text', value: 'Mait' }],
  ['R2', { kind: 'text', value: 'R2' }],
  ['   ', { kind: 'empty', value: '' }],
])('classifyQuery(%s)', (q, o) => expect(classifyQuery(q)).toEqual(o))

it('formatDate always has the year', () => expect(formatDate('2026-12-05')).toBe('5 Dec 2026'))
it('formatDay', () => expect(formatDay('2026-12-10')).toBe('Thu, 10 Dec'))
it.each([['2026-12-02', 'overdue'], ['2026-12-03', 'today'], ['2026-12-05', 'soon'], ['2026-12-06', 'later']])(
  'deliveryTone(%s)', (d, t) => expect(deliveryTone(d, '2026-12-03')).toBe(t))

it.each([
  ['2026-12-03', 'today'],
  ['2026-12-04', 'tomorrow'],
  ['2026-12-10', 'in 7 days'],
  ['2026-12-02', 'yesterday'],
  ['2026-11-30', '3 days ago'],
])('relativeDay(%s)', (date, text) => expect(relativeDay(date, '2026-12-03')).toBe(text))
