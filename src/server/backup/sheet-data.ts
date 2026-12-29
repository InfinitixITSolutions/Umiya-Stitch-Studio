import 'server-only'
import { parseSnapshot, type Snapshot } from '@/lib/measurement-values'
import type { PaymentMethod } from '@/lib/order-schema'
import type { OrderStatus } from '@/lib/order-status'
import type { DB } from '@/server/db'

export type SheetItem = {
  personId: string
  /** null for an "Other" line such as an alteration. */
  garmentTypeId: string | null
  name: string
  qty: number
  ratePaise: number
  notes: string
  deliveredAt: string | null
  snapshot: Snapshot | null
}

export type SheetPayment = { amountPaise: number; method: PaymentMethod; paidOn: string; note: string }

export type SheetOrder = {
  slipNo: number
  status: OrderStatus
  mobile: string
  altMobile: string | null
  bookingDate: string
  deliveryDate: string
  adjustmentPaise: number
  /** What the whole order costs; null when each item has its rate. */
  fixedTotalPaise: number | null
  tailorName: string | null
  notes: string
  totalPaise: number
  paidPaise: number
  /** In slip order. */
  items: SheetItem[]
  /** Oldest first. */
  payments: SheetPayment[]
}

export type SheetPerson = {
  id: string
  name: string
  customerNo: number
  removed: boolean
  notes: string
  mobile: string
  altMobile: string | null
  /** The newest measurements of each garment, with the labels the fields have now. */
  current: { garmentTypeId: string; snapshot: Snapshot }[]
}

/** What the spreadsheet is made from. Orders: newest slip first. People: everyone, by customer number. */
export type SheetData = { shopName: string; orders: SheetOrder[]; people: SheetPerson[] }

/** Rows as the statement gives them: measurements are not checked yet. */
type ReadItem = Omit<SheetItem, 'snapshot'> & { snapshot: unknown }
type ReadOrder = Omit<SheetOrder, 'items'> & { items: ReadItem[] }
type ReadPerson = Omit<SheetPerson, 'current'> & { current: { garmentTypeId: string; snapshot: unknown }[] }

/**
 * One statement, on purpose: a statement sees the database at one moment. Read table by table, a payment
 * or an order saved in between would make the sheet disagree with itself.
 *
 * Current measurements come in the shape an order item keeps them (private.item_snapshot), with
 * archived fields too, since what was measured still counts.
 */
const SHEET_SQL = `
select
  coalesce((select s.name from public.shop_settings s where s.id = 1), '') as "shopName",
  coalesce((
    select json_agg(json_build_object(
      'slipNo', o.slip_no,
      'status', o.status,
      'mobile', a.mobile,
      'altMobile', a.alt_mobile,
      'bookingDate', o.booking_date,
      'deliveryDate', o.delivery_date,
      'adjustmentPaise', o.adjustment_paise,
      'fixedTotalPaise', o.fixed_total_paise,
      'tailorName', o.tailor_name,
      'notes', o.notes,
      'totalPaise', t.total_paise,
      'paidPaise', t.paid_paise,
      'items', coalesce((
        select json_agg(json_build_object(
          'personId', i.person_id,
          'garmentTypeId', i.garment_type_id,
          'name', i.item_name,
          'qty', i.qty,
          'ratePaise', i.rate_paise,
          'notes', i.notes,
          'deliveredAt', i.delivered_at,
          'snapshot', i.measurements
        ) order by i.sort_order, i.created_at)
        from public.order_items i
        where i.order_id = o.id
      ), '[]'::json),
      'payments', coalesce((
        select json_agg(json_build_object(
          'amountPaise', pm.amount_paise,
          'method', pm.method,
          'paidOn', pm.paid_on,
          'note', pm.note
        ) order by pm.paid_on, pm.created_at)
        from public.payments pm
        where pm.order_id = o.id
      ), '[]'::json)
    ) order by o.slip_no desc)
    from public.orders o
    join public.accounts a on a.id = o.account_id
    join public.order_totals t on t.order_id = o.id
  ), '[]'::json) as orders,
  coalesce((
    select json_agg(json_build_object(
      'id', p.id,
      'name', p.name,
      'customerNo', p.customer_no,
      'removed', p.archived_at is not null,
      'notes', p.notes,
      'mobile', a.mobile,
      'altMobile', a.alt_mobile,
      'current', coalesce((
        select json_agg(json_build_object(
          'garmentTypeId', g.id,
          'snapshot', json_build_object(
            'garment', g.name,
            'fields', coalesce((
              select json_agg(json_build_object('id', f.id, 'label', f.label, 'type', f.field_type, 'value', c."values" -> f.id::text)
                              order by f.sort_order, f.created_at)
              from public.measurement_fields f
              where f.garment_type_id = g.id and c."values" ? f.id::text
            ), '[]'::json)
          )
        ) order by g.sort_order, g.name)
        from public.person_current_measurements c
        join public.garment_types g on g.id = c.garment_type_id
        where c.person_id = p.id
      ), '[]'::json)
    ) order by p.customer_no)
    from public.people p
    join public.accounts a on a.id = p.account_id
  ), '[]'::json) as people`

/** Everything the spreadsheet shows, read at one moment. */
export async function readSheetData(db: DB): Promise<SheetData> {
  const [read] = await db.query<{ shopName: string; orders: ReadOrder[]; people: ReadPerson[] }>(SHEET_SQL)
  return {
    shopName: read.shopName,
    orders: read.orders.map((order) => ({ ...order, items: order.items.map((item) => ({ ...item, snapshot: parseSnapshot(item.snapshot) })) })),
    people: read.people.map((person) => ({
      ...person,
      current: person.current.flatMap(({ garmentTypeId, snapshot }) => {
        const parsed = parseSnapshot(snapshot)
        return parsed ? [{ garmentTypeId, snapshot: parsed }] : []
      }),
    })),
  }
}
