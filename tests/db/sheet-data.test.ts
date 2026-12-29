import { randomUUID } from 'node:crypto'
import { readSheetData, type SheetData } from '@/server/backup/sheet-data'
import { sheetRows } from '@/server/backup/sheet-rows'
import type { DB } from '@/server/db'
import { getOrder } from '@/server/orders'
import { withUser, type Q } from './helpers'

const randomDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('')
const randomMobile = () => `9${randomDigits(9)}`

/** The app's database handle over the test transaction, counting the statements it is asked for. */
function dbOver(q: Q) {
  const asked: string[] = []
  const db = { userId: null, query: (sql: string, params?: unknown[]) => (asked.push(sql), q(sql, params)) } as unknown as DB
  return { db, asked }
}
const read = (q: Q) => readSheetData(dbOver(q).db)

async function customer(q: Q, name: string, altMobile: string | null = null) {
  const mobile = randomMobile()
  const [c] = await q(`select * from create_customer($1, $2, $3)`, [mobile, name, altMobile])
  return { accountId: c.account_id as string, personId: c.person_id as string, mobile }
}

/** The Shirt garment with its field ids by label. */
async function shirt(q: Q) {
  const [{ id }] = await q(`select id from garment_types where name = 'Shirt'`)
  const fields = await q<{ id: string; label: string }>(`select id, label from measurement_fields where garment_type_id = $1`, [id])
  return { id: id as string, field: (label: string) => fields.find((f) => f.label === label)!.id }
}

type Item = { person_id: string; garment_type_id: string | null; item_name?: string; qty: number; rate_paise: number; values: unknown; notes?: string; id?: string }
async function book(q: Q, accountId: string, items: Item[], over: { advance?: number; adjustment?: number; total?: number; tailor?: string; notes?: string } = {}) {
  const [o] = await q(`select * from create_order($1, $2, '2026-12-03', '2026-12-10', $3, $4, $5::jsonb, $6, 'upi', $7, null, $8)`, [
    randomUUID(), accountId, over.adjustment ?? 0, over.notes ?? '', JSON.stringify(items), over.advance ?? 0, over.total ?? null, over.tailor ?? null,
  ])
  return { orderId: o.order_id as string, slipNo: o.slip_no as number }
}
const v = (value: number, loose = false) => ({ v: value, loose })
const orderOf = (data: SheetData, slipNo: number) => data.orders.find((order) => order.slipNo === slipNo)!
const personOf = (data: SheetData, id: string) => data.people.find((person) => person.id === id)!
const rowsOf = (data: SheetData, name: string) => sheetRows(data).filter((row) => row.customer.includes(name))

it('reads everything in one statement, so the sheet is one moment in the database', async () => {
  await withUser({ member: true }, async (q) => {
    const { db, asked } = dbOver(q)
    const data = await readSheetData(db)
    expect(asked).toHaveLength(1)
    expect(data.shopName).not.toBe('')
  })
})

it('says about an order exactly what the order page says', async () => {
  await withUser({ member: true }, async (q) => {
    const { id: shirtId, field } = await shirt(q)
    const who = await customer(q, 'Father', '9876500011')
    const [son] = await q(`select * from add_person($1, 'Son')`, [who.accountId])
    const { orderId, slipNo } = await book(
      q,
      who.accountId,
      [
        { person_id: who.personId, garment_type_id: shirtId, qty: 2, rate_paise: 60050, values: { [field('Chest')]: v(40.25), [field('Stomach')]: v(38.75, true) }, notes: 'Double pocket' },
        { person_id: son.person_id, garment_type_id: null, item_name: 'Alteration', qty: 1, rate_paise: 20000, values: null },
      ],
      { advance: 50000, adjustment: -10000, tailor: 'One-off Tailor', notes: 'For wedding' },
    )
    await q(`select add_payment($1, 12345, 'cash', '2026-12-05', 'Second')`, [orderId])
    const [piece] = await q(`select id from order_items where order_id = $1 and garment_type_id is null`, [orderId])
    await q(`select mark_item_delivered($1, true)`, [piece.id])

    const page = (await getOrder(dbOver(q).db, orderId))!
    const sheet = orderOf(await read(q), slipNo)

    expect(sheet).toEqual({
      slipNo, status: page.status, mobile: who.mobile, altMobile: '9876500011', bookingDate: '2026-12-03', deliveryDate: '2026-12-10',
      adjustmentPaise: -10000, fixedTotalPaise: null, tailorName: 'One-off Tailor', notes: 'For wedding',
      totalPaise: page.totalPaise, paidPaise: page.paidPaise,
      items: page.items.map((item) => ({
        personId: item.personId, garmentTypeId: item.garmentTypeId, name: item.name, qty: item.qty, ratePaise: item.ratePaise,
        notes: item.notes, deliveredAt: item.deliveredAt === null ? null : expect.any(String), snapshot: item.snapshot,
      })),
      payments: page.payments.map(({ amountPaise, method, paidOn, note }) => ({ amountPaise, method, paidOn, note })),
    })
    expect([sheet.totalPaise, sheet.paidPaise]).toEqual([130100, 62345])
    expect(new Date(sheet.items[1].deliveredAt!).getTime()).toBe(new Date(page.items[1].deliveredAt!).getTime())
  })
})

it('gives orders newest slip first, and people by customer number', async () => {
  await withUser({ member: true }, async (q) => {
    const { id } = await shirt(q)
    const who = await customer(q, 'Sorted')
    const item = { person_id: who.personId, garment_type_id: id, qty: 1, rate_paise: 100, values: null }
    const first = await book(q, who.accountId, [item])
    const second = await book(q, who.accountId, [item])
    const data = await read(q)
    expect(data.orders.slice(0, 2).map((order) => order.slipNo)).toEqual([second.slipNo, first.slipNo])
    const numbers = data.people.map((person) => person.customerNo)
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
  })
})

it('keeps the order on the mobile it was booked with when the person moves to another', async () => {
  await withUser({ member: true }, async (q) => {
    const { id, field } = await shirt(q)
    const who = await customer(q, 'Moved')
    await book(q, who.accountId, [{ person_id: who.personId, garment_type_id: id, qty: 1, rate_paise: 100, values: { [field('Chest')]: v(40) } }])
    const newMobile = randomMobile()
    await q(`select move_person($1, $2)`, [who.personId, newMobile])
    await q(`select save_measurements($1, $2, $3::jsonb)`, [who.personId, id, JSON.stringify({ [field('Chest')]: v(41.75) })])

    expect(rowsOf(await read(q), 'Moved')).toMatchObject([
      { status: 'Booked', mobile: who.mobile },
      { status: 'Latest measurements', mobile: newMobile, measurements: [{ label: 'Shirt', fields: ['Chest 41.75'] }] },
    ])
  })
})

it('has customers with no order, removed ones too, with the labels of fields archived since', async () => {
  await withUser({ member: true }, async (q) => {
    const { id, field } = await shirt(q)
    const who = await customer(q, 'Measured Once')
    await q(`select save_measurements($1, $2, $3::jsonb)`, [who.personId, id, JSON.stringify({ [field('Collar')]: v(15.75), [field('Length')]: v(28.25) })])
    await q(`update measurement_fields set archived_at = now() where id = $1`, [field('Collar')])
    await q(`update people set archived_at = now(), notes = 'Tall' where id = $1`, [who.personId])

    const data = await read(q)
    expect(personOf(data, who.personId)).toMatchObject({ removed: true, notes: 'Tall', mobile: who.mobile, altMobile: null })
    // In the garment's field order, not the order they were typed.
    expect(rowsOf(data, 'Measured Once')).toMatchObject([{ status: 'No order yet', measurements: [{ label: 'Shirt', fields: ['Length 28.25', 'Collar 15.75'] }] }])
  })
})

it('shows the measurements an older slip was given last', async () => {
  await withUser({ member: true }, async (q) => {
    const { id, field } = await shirt(q)
    const who = await customer(q, 'Edited Old')
    const item = (chest: number) => ({ person_id: who.personId, garment_type_id: id, qty: 1, rate_paise: 100, values: { [field('Chest')]: v(chest) } })
    const older = await book(q, who.accountId, [item(40)])
    await book(q, who.accountId, [item(41)])
    expect(rowsOf(await read(q), 'Edited Old')).toHaveLength(2)

    const [{ id: pieceId }] = await q(`select id from order_items where order_id = $1`, [older.orderId])
    await q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb, null, null, null)`, [older.orderId, JSON.stringify([{ ...item(42.5), id: pieceId }])])
    expect(rowsOf(await read(q), 'Edited Old')[2]).toMatchObject({ status: 'Latest measurements', measurements: [{ label: 'Shirt', fields: ['Chest 42.5'] }] })
  })
})

it('keeps the measurements of a deleted order as a customer row', async () => {
  await withUser({ member: true }, async (q) => {
    const { id, field } = await shirt(q)
    const who = await customer(q, 'Deleted Slip')
    const { orderId } = await book(q, who.accountId, [{ person_id: who.personId, garment_type_id: id, qty: 1, rate_paise: 100, values: { [field('Chest')]: v(39.25) } }])
    await q(`select delete_order($1)`, [orderId])
    expect(rowsOf(await read(q), 'Deleted Slip')).toMatchObject([{ status: 'No order yet', measurements: [{ fields: ['Chest 39.25'] }] }])
  })
})
