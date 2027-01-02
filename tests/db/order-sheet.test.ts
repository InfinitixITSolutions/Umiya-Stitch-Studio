import { randomUUID } from 'node:crypto'
import { withUser, type Q } from './helpers'

const inches = (v: number) => ({ v, loose: false })

async function setUp(q: Q) {
  const mobile = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  const [customer] = await q(`select * from create_customer($1, 'Sheet Test')`, [mobile])
  const field = async (garment: string, label: string) => {
    const [row] = await q(
      `select f.id, f.garment_type_id from measurement_fields f join garment_types g on g.id = f.garment_type_id
        where g.name = $1 and f.label = $2`,
      [garment, label],
    )
    return row as { id: string; garment_type_id: string }
  }
  const chest = await field('Shirt', 'Chest')
  const length = await field('Kurta', 'Length')
  return {
    accountId: customer.account_id as string,
    personId: customer.person_id as string,
    shirt: chest.garment_type_id,
    chest: chest.id,
    kurta: length.garment_type_id,
    kurtaLength: length.id,
  }
}
type Ctx = Awaited<ReturnType<typeof setUp>>

const sheetOf = (c: Ctx, chest: number, kurtaLength: number, personId = c.personId) => [
  {
    person_id: personId,
    garments: [
      { garment_type_id: c.shirt, values: { [c.chest]: inches(chest) } },
      { garment_type_id: c.kurta, values: { [c.kurtaLength]: inches(kurtaLength) } },
    ],
  },
]
const kurtaItem = (c: Ctx, length: number) => ({
  person_id: c.personId,
  garment_type_id: c.kurta,
  qty: 1,
  rate_paise: 0,
  values: { [c.kurtaLength]: inches(length) },
})

async function book(q: Q, c: Ctx, items: unknown[], sheet: unknown, clientRef: string = randomUUID()) {
  const [row] = await q(
    `select * from create_order($1, $2, '2027-01-02', '2027-01-09', 0, '', $3::jsonb, 0, 'cash', null, null, null, $4::jsonb)`,
    [clientRef, c.accountId, JSON.stringify(items), sheet === null ? null : JSON.stringify(sheet)],
  )
  return row.order_id as string
}
const edit = (q: Q, orderId: string, items: unknown[], sheet: unknown) =>
  q(`select update_order($1, '2027-01-02', '2027-01-09', 0, '', $2::jsonb, null, null, null, $3::jsonb)`, [
    orderId,
    JSON.stringify(items),
    JSON.stringify(sheet),
  ])
const savedSheet = async (q: Q, orderId: string) =>
  (await q(`select measurement_sheet from orders where id = $1`, [orderId]))[0].measurement_sheet
const current = async (q: Q, personId: string, garmentId: string) =>
  (await q(`select "values" from person_current_measurements where person_id = $1 and garment_type_id = $2`, [personId, garmentId]))[0]?.values
const measureAgain = (q: Q, personId: string, garmentId: string, fieldId: string, v: number) =>
  q(`select save_measurements($1, $2, $3::jsonb)`, [personId, garmentId, JSON.stringify({ [fieldId]: inches(v) })])
const itemsOf = (q: Q, orderId: string) => q(`select id, measurements from order_items where order_id = $1 order by sort_order`, [orderId])

it('keeps the whole sheet with the order, and what was measured but not ordered as the current measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))

    const [person] = await savedSheet(q, orderId)
    expect(person.person_id).toBe(c.personId)
    expect(person.garments).toEqual([
      { garment_type_id: c.shirt, garment: 'Shirt', fields: [{ id: c.chest, label: 'Chest', type: 'number', value: inches(33.5) }] },
      { garment_type_id: c.kurta, garment: 'Kurta', fields: [{ id: c.kurtaLength, label: 'Length', type: 'number', value: inches(39.5) }] },
    ])
    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(33.5) })
    const [item] = await itemsOf(q, orderId)
    expect(item.measurements.fields).toHaveLength(1)
  })
})

it('marks an order booked without a sheet as Detailed, and one with an empty sheet as Simple', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    expect(await savedSheet(q, await book(q, c, [kurtaItem(c, 39.5)], null))).toBeNull()
    expect(await savedSheet(q, await book(q, c, [kurtaItem(c, 39.5)], []))).toEqual([])
  })
})

it('keeps a person without measurements, and leaves out garments without values', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [{ ...kurtaItem(c, 39.5), values: null }], [
      { person_id: c.personId, garments: [{ garment_type_id: c.shirt, values: {} }] },
    ])
    expect(await savedSheet(q, orderId)).toEqual([{ person_id: c.personId, garments: [] }])
  })
})

it('an edit that leaves the sheet alone keeps newer measurements, even when a garment is added', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(
      q,
      c,
      [{ ...kurtaItem(c, 39.5), garment_type_id: c.shirt, values: { [c.chest]: inches(33.5) } }],
      sheetOf(c, 33.5, 39.5),
    )
    await measureAgain(q, c.personId, c.shirt, c.chest, 36)
    await measureAgain(q, c.personId, c.kurta, c.kurtaLength, 41)
    await q(`update measurement_fields set label = 'Chest (round)' where id = $1`, [c.chest])

    const [shirt] = await itemsOf(q, orderId)
    const shirtItem = { id: shirt.id, person_id: c.personId, garment_type_id: c.shirt, qty: 2, rate_paise: 0, values: { [c.chest]: inches(33.5) } }
    await edit(q, orderId, [shirtItem, kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))

    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(36) })
    expect(await current(q, c.personId, c.kurta)).toEqual({ [c.kurtaLength]: inches(41) })
    // The untouched garment keeps the label it was booked with.
    expect((await savedSheet(q, orderId))[0].garments[0].fields[0].label).toBe('Chest')
  })
})

it('an edit saves only the garment that changed as the new current measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))
    await measureAgain(q, c.personId, c.kurta, c.kurtaLength, 41)
    const [item] = await itemsOf(q, orderId)

    await edit(q, orderId, [{ ...kurtaItem(c, 39.5), id: item.id }], sheetOf(c, 34, 39.5))

    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(34) })
    expect(await current(q, c.personId, c.kurta)).toEqual({ [c.kurtaLength]: inches(41) })
    expect((await savedSheet(q, orderId))[0].garments[0].fields[0].value).toEqual(inches(34))
  })
})

it('a garment that was not changed on the form never replaces the current measurements, ordered or not', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    // Measured again on another phone while this order was being typed.
    await measureAgain(q, c.personId, c.shirt, c.chest, 36)
    await measureAgain(q, c.personId, c.kurta, c.kurtaLength, 41)
    const [person] = sheetOf(c, 33.5, 39.5)
    const untouched = [{ ...person, garments: person.garments.map((garment) => ({ ...garment, changed: false })) }]

    const orderId = await book(q, c, [kurtaItem(c, 39.5)], untouched)

    expect(await current(q, c.personId, c.shirt)).toEqual({ [c.chest]: inches(36) })
    expect(await current(q, c.personId, c.kurta)).toEqual({ [c.kurtaLength]: inches(41) })
    // The order still keeps what was on its sheet.
    expect((await savedSheet(q, orderId))[0].garments[0].fields[0].value).toEqual(inches(33.5))
  })
})

it('keeps the sheet when update_order is called without one', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const orderId = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5))
    const before = await savedSheet(q, orderId)
    const [item] = await itemsOf(q, orderId)
    await q(`select update_order($1, '2027-01-02', '2027-01-10', 0, '', $2::jsonb, null, null, null)`, [
      orderId,
      JSON.stringify([{ ...kurtaItem(c, 39.5), id: item.id }]),
    ])
    expect(await savedSheet(q, orderId)).toEqual(before)
  })
})

it('refuses a sheet for someone else, with a field of another garment, or with a bad value', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const other = await setUp(q)
    const items = [kurtaItem(c, 39.5)]
    const shirtWith = (values: unknown) => [{ person_id: c.personId, garments: [{ garment_type_id: c.shirt, values }] }]
    await expect(book(q, c, items, sheetOf(c, 33.5, 39.5, other.personId))).rejects.toThrow(/person_not_in_account/)
    await expect(book(q, c, items, shirtWith({ [c.kurtaLength]: inches(39) }))).rejects.toThrow(/unknown_field/)
    await expect(book(q, c, items, shirtWith({ [c.chest]: { v: 'wide' } }))).rejects.toThrow(/bad_value/)
    await expect(
      book(q, c, items, [{ person_id: c.personId, garments: [{ garment_type_id: randomUUID(), values: {} }] }]),
    ).rejects.toThrow(/unknown_garment/)
  })
})

it('a repeated save returns the same order', async () => {
  await withUser({ member: true }, async (q) => {
    const c = await setUp(q)
    const ref = randomUUID()
    const first = await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5), ref)
    expect(await book(q, c, [kurtaItem(c, 39.5)], sheetOf(c, 33.5, 39.5), ref)).toBe(first)
  })
})
