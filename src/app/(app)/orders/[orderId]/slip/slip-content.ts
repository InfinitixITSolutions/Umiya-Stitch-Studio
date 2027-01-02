import { sheetLines, sheetParts, type SheetParts, type ShownField } from '@/lib/measurement-sheet'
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

export type MeasuredPiece = { item: OrderItemDetail; fields: ShownField[] }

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

export type PrintedSheet = SheetParts & {
  personId: string
  personName: string
  /** "Shirt ×2, Kurta ×1" */
  ordered: string
  /** "Kurta: Loose fit" */
  notes: string[]
  /** The sheet as text, for the bill. */
  lines: string[]
}

/** The sheets of a Simple order: of everyone with a garment on it. Who was only measured has nothing to stitch. */
export function printedSheets(order: OrderDetail): PrintedSheet[] {
  return (order.sheet ?? []).flatMap((person) => {
    const items = order.items.filter((item) => item.personId === person.personId && item.garmentTypeId !== null)
    if (items.length === 0) return []
    return [
      {
        ...sheetParts(person.garments),
        personId: person.personId,
        personName: person.personName,
        ordered: items.map((item) => `${item.name} ×${item.qty}`).join(', '),
        notes: items.flatMap((item) => (item.notes ? [`${item.name}: ${item.notes}`] : [])),
        lines: sheetLines(person.garments),
      },
    ]
  })
}

/** Whether there is anything to print on a measurement sheet. */
export function hasMeasurements(order: OrderDetail): boolean {
  if (order.sheet) return printedSheets(order).some((sheet) => sheet.lines.length > 0)
  return order.items.some((item) => measurementsOf(item) !== '')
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
