import 'server-only'
import { formatDate, shopDateOf } from '@/lib/dates'
import { displayValue, type Snapshot } from '@/lib/measurement-values'
import { balanceLabel, formatRupees, isUnpriced } from '@/lib/money'
import { PAYMENT_METHOD_LABEL } from '@/lib/order-schema'
import { STATUS_LABEL, type OrderStatus } from '@/lib/order-status'
import type { SheetData, SheetItem, SheetOrder, SheetPerson } from './sheet-data'

/** One row of the spreadsheet, worded for the owner. Text with several lines has them split by "\n". */
export type SheetRow = {
  status: string
  /** What the status cell is coloured by: the order's status, or a customer row. */
  tone: OrderStatus | 'customer'
  /** null on a customer row. */
  slipNo: number | null
  customer: string
  mobile: string
  altMobile: string | null
  bookingDate: string | null
  deliveryDate: string | null
  items: string
  totalPaise: number | null
  /** An order whose price is not set yet: its total of 0 is not a price. */
  unpriced: boolean
  paidPaise: number | null
  duePaise: number | null
  refundPaise: number | null
  payments: string
  /** One block per piece; fields like "Chest 40.25". */
  measurements: { label: string; fields: string[] }[]
  tailor: string
  notes: string
}

/**
 * The rows of the shop's spreadsheet: every order, newest slip first, then the customers who have
 * something no order shows (no order yet, or measurements newer than their slips).
 */
export function sheetRows({ orders, people }: SheetData): SheetRow[] {
  const byId = new Map(people.map((person) => [person.id, person]))
  return [...orders.map((order) => orderRow(order, byId)), ...customerRows(orders, people)]
}

const lines = (...parts: (string | false | null)[]) => parts.filter(Boolean).join('\n')
const customerText = (person: SheetPerson) => `${person.name} (#${person.customerNo}${person.removed ? ', removed' : ''})`

function orderRow(order: SheetOrder, byId: Map<string, SheetPerson>): SheetRow {
  const people = [...new Set(order.items.map((item) => item.personId))].flatMap((id) => byId.get(id) ?? [])
  const several = people.length > 1
  /** "Shirt", or "Son, Shirt" when the order is for more than one person. */
  const label = (item: SheetItem) => (several ? `${byId.get(item.personId)?.name ?? ''}, ${item.name}` : item.name)

  const cancelled = order.status === 'cancelled'
  const unpriced = isUnpriced(order.totalPaise)
  // As on the order page: nothing to settle without a price, and nothing is claimed about a cancelled order.
  const balance = cancelled || unpriced ? null : balanceLabel(order.totalPaise, order.paidPaise)
  // With one total for the order, the database does not use the rates or the adjustment.
  const priced = order.fixedTotalPaise === null

  return {
    status: STATUS_LABEL[order.status],
    tone: order.status,
    slipNo: order.slipNo,
    customer: people.map(customerText).join('\n'),
    mobile: order.mobile,
    altMobile: order.altMobile,
    bookingDate: order.bookingDate,
    deliveryDate: order.deliveryDate,
    items: lines(...order.items.map((item) => itemText(item, label(item), priced)), priced && adjustmentText(order.adjustmentPaise)),
    totalPaise: order.totalPaise,
    unpriced,
    paidPaise: order.paidPaise,
    duePaise: balance?.kind === 'due' ? balance.amountPaise : null,
    refundPaise: balance?.kind === 'refund' ? balance.amountPaise : null,
    payments: order.payments
      .map((payment) => `${formatDate(payment.paidOn)}: ${formatRupees(payment.amountPaise)} ${PAYMENT_METHOD_LABEL[payment.method]}${payment.note ? ` (${payment.note})` : ''}`)
      .join('\n'),
    measurements: order.items.flatMap((item) => measurementBlock(label(item), item.snapshot)),
    tailor: order.tailorName ?? '',
    notes: lines(
      order.notes,
      ...order.items.map((item) => item.notes && `${label(item)}: ${item.notes}`),
      ...people.map((person) => person.notes && `${several ? `Customer ${person.name}` : 'Customer'}: ${person.notes}`),
      cancelled && order.paidPaise > 0 && `${formatRupees(order.paidPaise)} was paid on this cancelled order`,
    ),
  }
}

function itemText(item: SheetItem, label: string, priced: boolean): string {
  let price = ''
  if (priced && item.ratePaise === 0) price = ', price not set'
  else if (priced && item.qty > 1) price = ` @ ${formatRupees(item.ratePaise)} = ${formatRupees(item.qty * item.ratePaise)}`
  else if (priced) price = ` = ${formatRupees(item.ratePaise)}`
  return lines(`${label} × ${item.qty}${price}`, item.deliveredAt !== null && `    given ${formatDate(shopDateOf(item.deliveredAt))}`)
}

function adjustmentText(paise: number): string {
  if (paise === 0) return ''
  return paise < 0 ? `Discount −${formatRupees(-paise)}` : `Extra ${formatRupees(paise)}`
}

/** The filled fields by field id, as shown: "40.25", "38.25+", "Chinese". */
function shownValues(snapshot: Snapshot): Map<string, string> {
  return new Map(
    snapshot.fields.flatMap((field) => {
      const shown = displayValue(field.type, field.value)
      return shown ? [[field.id, shown] as const] : []
    }),
  )
}

function measurementBlock(label: string, snapshot: Snapshot | null): SheetRow['measurements'] {
  if (!snapshot) return []
  const shown = shownValues(snapshot)
  const fields = snapshot.fields.filter((field) => shown.has(field.id)).map((field) => `${field.label} ${shown.get(field.id)}`)
  return fields.length > 0 ? [{ label, fields }] : []
}

const garmentKey = (personId: string, garmentTypeId: string) => `${personId} ${garmentTypeId}`

/**
 * For each person and garment, the measurements a reader would take as the latest: those on the newest
 * slip that has any. Of two pieces on one slip the later counts, as it does when an order is saved.
 */
function newestOnSlips(orders: SheetOrder[]): Map<string, Map<string, string>> {
  const newest = new Map<string, Map<string, string>>()
  for (const order of orders) {
    const onThisSlip = new Map<string, Map<string, string>>()
    for (const item of order.items) {
      if (!item.garmentTypeId || !item.snapshot) continue
      const shown = shownValues(item.snapshot)
      if (shown.size > 0) onThisSlip.set(garmentKey(item.personId, item.garmentTypeId), shown)
    }
    for (const [key, shown] of onThisSlip) if (!newest.has(key)) newest.set(key, shown)
  }
  return newest
}

const sameValues = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([id, shown]) => b.get(id) === shown)

function customerRows(orders: SheetOrder[], people: SheetPerson[]): SheetRow[] {
  const ordered = new Set(orders.flatMap((order) => order.items.map((item) => item.personId)))
  const newest = newestOnSlips(orders)

  return people.flatMap((person): SheetRow[] => {
    const hasOrder = ordered.has(person.id)
    // Compared by value: a set linked to an order can still be newer than the newest slip (an older slip, edited last).
    const unseen = person.current.filter(({ garmentTypeId, snapshot }) => {
      const onSlip = newest.get(garmentKey(person.id, garmentTypeId))
      return !onSlip || !sameValues(shownValues(snapshot), onSlip)
    })
    const measurements = unseen.flatMap(({ snapshot }) => measurementBlock(snapshot.garment, snapshot))
    if (hasOrder && measurements.length === 0) return []

    return [
      {
        status: hasOrder ? 'Latest measurements' : 'No order yet',
        tone: 'customer',
        slipNo: null,
        customer: customerText(person),
        mobile: person.mobile,
        altMobile: person.altMobile,
        bookingDate: null,
        deliveryDate: null,
        items: '',
        totalPaise: null,
        unpriced: false,
        paidPaise: null,
        duePaise: null,
        refundPaise: null,
        payments: '',
        measurements,
        tailor: '',
        notes: person.notes && `Customer: ${person.notes}`,
      },
    ]
  })
}
