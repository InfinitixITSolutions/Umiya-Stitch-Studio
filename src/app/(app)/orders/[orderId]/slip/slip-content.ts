import { displayValue, summarizeSnapshot } from '@/lib/measurement-values'
import { formatRupees, isUnpriced } from '@/lib/money'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'

/** What a slip says, whatever paper it is on: the A5 slip and the roll slip both read it from here. */

/** Everyone on the order, once each. */
export const namesOn = (order: OrderDetail) => [...new Set(order.items.map((item) => item.personName))]

/** An item's measurements on one line, or '' when it has none. */
export const measurementsOf = (item: OrderItemDetail) => (item.snapshot ? summarizeSnapshot(item.snapshot) : '')

/** With one total for the whole order, the slip shows no rate or amount on the items. */
export const isPricedByItem = (order: OrderDetail) => order.fixedTotalPaise === null

export type MeasuredPiece = { item: OrderItemDetail; fields: { id: string; label: string; shown: string }[] }

/** The items that have measurements, with the filled ones as they are written. */
export function measuredPieces(order: OrderDetail): MeasuredPiece[] {
  return order.items.flatMap((item) => {
    const fields = (item.snapshot?.fields ?? []).flatMap((field) => {
      const shown = displayValue(field.type, field.value)
      return shown ? [{ id: field.id, label: field.label, shown }] : []
    })
    return fields.length > 0 ? [{ item, fields }] : []
  })
}

export type MoneyLine = { label: string; value: string; weight?: 'strong' | 'big' }

/** The lines under the items: discount or extra, total, paid, and what is left either way. */
export function moneyLines(order: OrderDetail): MoneyLine[] {
  const lines: MoneyLine[] = []
  if (isPricedByItem(order) && order.adjustmentPaise !== 0) {
    lines.push({ label: 'Items', value: formatRupees(order.itemsPaise) })
    lines.push(
      order.adjustmentPaise < 0
        ? { label: 'Discount', value: `−${formatRupees(-order.adjustmentPaise)}` }
        : { label: 'Extra', value: formatRupees(order.adjustmentPaise) },
    )
  }
  const unpriced = isUnpriced(order.totalPaise)
  lines.push({ label: 'Total', value: unpriced ? 'To be confirmed' : formatRupees(order.totalPaise), weight: 'strong' })
  lines.push({ label: 'Paid', value: formatRupees(order.paidPaise) })
  if (unpriced) return lines
  if (order.balancePaise > 0) lines.push({ label: 'Remaining', value: formatRupees(order.balancePaise), weight: 'big' })
  else if (order.balancePaise < 0) lines.push({ label: 'Refund due', value: formatRupees(-order.balancePaise), weight: 'big' })
  else lines.push({ label: 'Paid in full', value: '', weight: 'big' })
  return lines
}
