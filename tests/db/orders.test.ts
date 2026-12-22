import { randomUUID } from 'node:crypto'
import { withUser, type Q } from './helpers'

type Item = {
  id?: string
  person_id: string
  garment_type_id: string | null
  item_name?: string | null
  qty: number
  rate_paise: number
  values?: Record<string, unknown> | null
  notes?: string
}

type OrderOverrides = {
  clientRef?: string
  accountId?: string
  personId?: string
  bookingDate?: string
  deliveryDate?: string
  adjustmentPaise?: number
  items?: (ctx: Ctx) => Item[]
  advancePaise?: number
  advanceMethod?: 'cash' | 'upi' | 'other'
}

type Ctx = { accountId: string; personId: string; shirt: string; pant: string; chest: string }

const randomMobile = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`

async function garment(q: Q, name: string): Promise<string> {
  const [r] = await q(`select id from garment_types where name = $1`, [name])
  return r.id
}

async function field(q: Q, garmentName: string, label: string): Promise<string> {
  const [r] = await q(
    `select f.id from measurement_fields f join garment_types g on g.id = f.garment_type_id
     where g.name = $1 and f.label = $2`,
    [garmentName, label],
  )
  return r.id
}

async function newCustomer(q: Q, name = 'Order Test') {
  const [c] = await q(`select * from create_customer($1, $2)`, [randomMobile(), name])
  return c as { account_id: string; person_id: string; customer_no: number }
}

const createOrder = (q: Q, args: unknown[]) =>
  q(`select * from create_order($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::payment_method)`, args)

/** Creates a customer (unless given) and an order with one Shirt item that has Chest 33½. */
async function newOrder(q: Q, o: OrderOverrides = {}) {
  let accountId = o.accountId
  let personId = o.personId
  if (!accountId || !personId) {
    const c = await newCustomer(q)
    accountId = c.account_id
    personId = c.person_id
  }
  const ctx: Ctx = {
    accountId,
    personId,
    shirt: await garment(q, 'Shirt'),
    pant: await garment(q, 'Pant'),
    chest: await field(q, 'Shirt', 'Chest'),
  }
  const items = o.items
    ? o.items(ctx)
    : [{ person_id: personId, garment_type_id: ctx.shirt, qty: 1, rate_paise: 80000, values: { [ctx.chest]: { v: 33.5, loose: false } }, notes: '' }]
  const clientRef = o.clientRef ?? randomUUID()
  const args = [
    clientRef,
    accountId,
    o.bookingDate ?? '2026-12-03',
    o.deliveryDate ?? '2026-12-10',
    o.adjustmentPaise ?? 0,
    '',
    JSON.stringify(items),
    o.advancePaise ?? 0,
    o.advanceMethod ?? 'cash',
  ]
  const [row] = await createOrder(q, args)
  return { orderId: row.order_id as string, slipNo: row.slip_no as number, clientRef, args, ...ctx }
}

const twoItems = (ctx: Ctx): Item[] => [
  { person_id: ctx.personId, garment_type_id: ctx.shirt, qty: 2, rate_paise: 80000, values: null },
  { person_id: ctx.personId, garment_type_id: ctx.pant, qty: 1, rate_paise: 120000, values: null },
]

async function totals(q: Q, orderId: string) {
  const [t] = await q(`select * from order_totals where order_id = $1`, [orderId])
  return t
}

it('issues increasing slip numbers from 1745 upward', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await newOrder(q)
    const b = await newOrder(q)
    expect(a.slipNo).toBeGreaterThanOrEqual(1745)
    expect(b.slipNo).toBe(a.slipNo + 1)
  })
})

it('same client_ref returns the same order (double tap)', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await newOrder(q)
    const [again] = await createOrder(q, a.args)
    expect(again.order_id).toBe(a.orderId)
    expect(again.slip_no).toBe(a.slipNo)
    expect(await q(`select 1 from orders where client_ref = $1`, [a.clientRef])).toHaveLength(1)
    // The repeat did not use up a slip number.
    const b = await newOrder(q)
    expect(b.slipNo).toBe(a.slipNo + 1)
  })
})

it('computes totals in SQL', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, { items: twoItems, adjustmentPaise: -10000, advancePaise: 100000 })
    expect(await totals(q, o.orderId)).toMatchObject({
      items_paise: 280000,
      adjustment_paise: -10000,
      total_paise: 270000,
      paid_paise: 100000,
      balance_paise: 170000,
    })
  })
})

it('order snapshot does not change when a field is renamed or re-measured', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q)
    await q(`update measurement_fields set label = 'Chest (round)' where id = $1`, [o.chest])
    await q(`select save_measurements($1, $2, jsonb_build_object($3::text, '{"v":35,"loose":false}'::jsonb))`, [o.personId, o.shirt, o.chest])
    const [item] = await q(`select item_name, measurements from order_items where order_id = $1`, [o.orderId])
    expect(item.item_name).toBe('Shirt')
    expect(item.measurements.garment).toBe('Shirt')
    expect(item.measurements.fields[0]).toMatchObject({ label: 'Chest', type: 'number', value: { v: 33.5, loose: false } })
  })
})

it('links a measurement set to the order', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q)
    expect(await q(`select 1 from measurement_sets where order_id = $1`, [o.orderId])).toHaveLength(1)
  })
})

it('does not add a measurement set when the values are the same as last time', async () => {
  await withUser({ member: true }, async (q) => {
    const first = await newOrder(q)
    await newOrder(q, { accountId: first.accountId, personId: first.personId })
    expect(await q(`select 1 from measurement_sets where person_id = $1`, [first.personId])).toHaveLength(1)
  })
})

it('rejects an item for a person outside the account', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await newCustomer(q, 'Account A')
    const b = await newCustomer(q, 'Account B')
    await expect(newOrder(q, { accountId: a.account_id, personId: b.person_id })).rejects.toThrow(/person_not_in_account/)
  })
})

it('validates the order', async () => {
  await withUser({ member: true }, async (q) => {
    await expect(newOrder(q, { items: () => [] })).rejects.toThrow(/no_items/)
    await expect(newOrder(q, { bookingDate: '2026-12-03', deliveryDate: '2026-12-01' })).rejects.toThrow(/delivery_before_booking/)
    await expect(newOrder(q, { items: (c) => [{ person_id: c.personId, garment_type_id: c.shirt, qty: 0, rate_paise: 100 }] })).rejects.toThrow(/bad_qty/)
    await expect(newOrder(q, { items: (c) => [{ person_id: c.personId, garment_type_id: c.shirt, qty: 1, rate_paise: -1 }] })).rejects.toThrow(/bad_rate/)
    await expect(newOrder(q, { items: (c) => [{ person_id: c.personId, garment_type_id: null, item_name: ' ', qty: 1, rate_paise: 100 }] })).rejects.toThrow(/item_name_required/)
    await expect(newOrder(q, { adjustmentPaise: -90000 })).rejects.toThrow(/bad_adjustment/)
  })
})

it('saves an "Other" line without measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, {
      items: (c) => [{ person_id: c.personId, garment_type_id: null, item_name: 'Alteration', qty: 1, rate_paise: 15000 }],
    })
    const [item] = await q(`select item_name, garment_type_id, measurements from order_items where order_id = $1`, [o.orderId])
    expect(item).toEqual({ item_name: 'Alteration', garment_type_id: null, measurements: null })
  })
})

it('locks delivered orders and auto-delivers when all pieces are delivered', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, { items: twoItems })
    const items = await q(`select id from order_items where order_id = $1 order by sort_order`, [o.orderId])
    await q(`select mark_item_delivered($1, true)`, [items[0].id])
    expect((await q(`select status from orders where id = $1`, [o.orderId]))[0].status).toBe('booked')
    await q(`select mark_item_delivered($1, true)`, [items[1].id])
    expect((await q(`select status from orders where id = $1`, [o.orderId]))[0].status).toBe('delivered')
    await expect(
      q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb, null, null, null)`, [o.orderId, JSON.stringify(twoItems(o))]),
    ).rejects.toThrow(/order_locked/)
  })
})

it('moves status only along allowed steps', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q)
    const status = async () => (await q(`select status from orders where id = $1`, [o.orderId]))[0].status
    await q(`select set_order_status($1, 'ready')`, [o.orderId])
    expect(await status()).toBe('ready')
    await q(`select set_order_status($1, 'delivered')`, [o.orderId])
    expect(await status()).toBe('delivered')
    expect((await q(`select count(*)::int as n from order_items where order_id = $1 and delivered_at is null`, [o.orderId]))[0].n).toBe(0)
    await q(`select set_order_status($1, 'ready')`, [o.orderId])
    await q(`select set_order_status($1, 'cancelled')`, [o.orderId])
    await expect(q(`select set_order_status($1, 'booked')`, [o.orderId])).rejects.toThrow(/bad_status_change/)
  })
})

it('edits an order: updates, adds and removes items, keeping snapshots that did not change', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q)
    const [shirtItem] = await q(`select id from order_items where order_id = $1`, [o.orderId])
    // Rename the field after booking; an edit that leaves the values alone keeps the old label.
    await q(`update measurement_fields set label = 'Chest (round)' where id = $1`, [o.chest])
    const items: Item[] = [
      { id: shirtItem.id, person_id: o.personId, garment_type_id: o.shirt, qty: 3, rate_paise: 70000, values: { [o.chest]: { v: 33.5, loose: false } } },
      { person_id: o.personId, garment_type_id: o.pant, qty: 1, rate_paise: 120000, values: null },
    ]
    await q(`select update_order($1, '2026-12-03', '2026-12-12', 5000, 'urgent', $2::jsonb, null, null, null)`, [o.orderId, JSON.stringify(items)])
    const rows = await q(`select id, item_name, qty, rate_paise, measurements from order_items where order_id = $1 order by sort_order`, [o.orderId])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ id: shirtItem.id, qty: 3, rate_paise: 70000 })
    expect(rows[0].measurements.fields[0].label).toBe('Chest')
    expect(rows[1].item_name).toBe('Pant')
    expect(await totals(q, o.orderId)).toMatchObject({ items_paise: 330000, total_paise: 335000 })
    const [order] = await q(`select delivery_date::text, notes from orders where id = $1`, [o.orderId])
    expect(order).toEqual({ delivery_date: '2026-12-12', notes: 'urgent' })

    // Changing the values re-snapshots that item (with today's labels) and saves a new set.
    items[0].values = { [o.chest]: { v: 34, loose: true } }
    await q(`select update_order($1, '2026-12-03', '2026-12-12', 5000, 'urgent', $2::jsonb, null, null, null)`, [o.orderId, JSON.stringify(items.slice(0, 1))])
    const after = await q(`select measurements from order_items where order_id = $1`, [o.orderId])
    expect(after).toHaveLength(1)
    expect(after[0].measurements.fields[0]).toMatchObject({ label: 'Chest (round)', value: { v: 34, loose: true } })
    expect(await q(`select 1 from measurement_sets where person_id = $1`, [o.personId])).toHaveLength(2)
  })
})

it('audits deleted payments and allows overpayment', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, { items: twoItems, adjustmentPaise: -10000 })
    expect((await totals(q, o.orderId)).total_paise).toBe(270000)
    await expect(q(`select add_payment($1, 0, 'cash', '2026-12-04', '')`, [o.orderId])).rejects.toThrow(/bad_amount/)
    const [{ add_payment: paymentId }] = await q(`select add_payment($1, 300000, 'upi', '2026-12-04', '')`, [o.orderId])
    expect((await totals(q, o.orderId)).balance_paise).toBe(-30000)
    await q(`select delete_payment($1, $2)`, [paymentId, randomUUID()])
    const audit = await q(`select amount_paise, method, deleted_by from payment_audit where order_id = $1`, [o.orderId])
    expect(audit).toHaveLength(1)
    expect(audit[0].amount_paise).toBe(300000)
    expect(audit[0].deleted_by).not.toBeNull()
    expect((await totals(q, o.orderId)).balance_paise).toBe(270000)
  })
})

it('delete_order removes the order and what hangs on it, but keeps the customer\'s measurements', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, { advancePaise: 50000 })
    // A payment deleted earlier left an audit row: it goes with the order.
    const [{ add_payment: paymentId }] = await q(`select add_payment($1, 1000, 'upi', '2026-12-04', '')`, [o.orderId])
    await q(`select delete_payment($1, $2)`, [paymentId, randomUUID()])
    // Any status can be deleted, a delivered order too.
    await q(`select set_order_status($1, 'delivered')`, [o.orderId])
    expect(await q(`select 1 from measurement_sets where order_id = $1`, [o.orderId])).toHaveLength(1)

    await q(`select delete_order($1)`, [o.orderId])

    for (const table of ['orders', 'order_items', 'payments', 'payment_audit']) {
      const column = table === 'orders' ? 'id' : 'order_id'
      expect(await q(`select 1 from ${table} where ${column} = $1`, [o.orderId]), table).toHaveLength(0)
    }
    const kept = await q(`select order_id from measurement_sets where person_id = $1`, [o.personId])
    expect(kept).toHaveLength(1)
    expect(kept[0].order_id).toBeNull()
    await expect(q(`select delete_order($1)`, [o.orderId])).rejects.toThrow(/order_not_found/)
  })
})

it('slip start only moves forward', async () => {
  await withUser({ member: true }, async (q) => {
    await newOrder(q)
    await expect(q(`select set_slip_start(1)`)).rejects.toThrow(/slip_start_too_low/)
    // Sequences are not rolled back between test runs, so start from whichever is higher.
    const [{ max }] = await q(`select greatest(max(slip_no), next_slip_no() - 1) as max from orders`)
    await q(`select set_slip_start($1)`, [max + 10])
    expect((await q(`select next_slip_no() as n`))[0].n).toBe(max + 10)
    const next = await newOrder(q)
    expect(next.slipNo).toBe(max + 10)
  })
})

// ── One total for the whole order (pricing_mode 'total') ───────────────────────

const createWithFixedTotal = (q: Q, o: Awaited<ReturnType<typeof newOrder>>, fixedTotalPaise: number | null, advancePaise = 0) =>
  q(`select * from create_order($1, $2, $3, $4, 0, '', $5::jsonb, $6, 'cash', $7)`, [
    randomUUID(),
    o.accountId,
    '2026-12-03',
    '2026-12-10',
    JSON.stringify([{ person_id: o.personId, garment_type_id: o.shirt, qty: 3, rate_paise: 0, values: null }]),
    advancePaise,
    fixedTotalPaise,
  ])

it('an order with a fixed total owes that total, whatever its item rates', async () => {
  await withUser({ member: true }, async (q) => {
    const base = await newOrder(q)
    const [row] = await createWithFixedTotal(q, base, 250000, 100000)
    expect(await totals(q, row.order_id)).toMatchObject({ items_paise: 0, total_paise: 250000, paid_paise: 100000, balance_paise: 150000 })
    const [order] = await q(`select fixed_total_paise from orders where id = $1`, [row.order_id])
    expect(order.fixed_total_paise).toBe(250000)
  })
})

it('an order without a fixed total still adds up its items and adjustment', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q, { items: twoItems, adjustmentPaise: -10000 })
    expect(await totals(q, o.orderId)).toMatchObject({ items_paise: 280000, total_paise: 270000 })
    const [order] = await q(`select fixed_total_paise from orders where id = $1`, [o.orderId])
    expect(order.fixed_total_paise).toBeNull()
  })
})

it('refuses a negative fixed total', async () => {
  await withUser({ member: true }, async (q) => {
    const base = await newOrder(q)
    await expect(createWithFixedTotal(q, base, -1)).rejects.toThrow(/bad_total/)
  })
})

it('sets, changes and clears the fixed total when an order is edited', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await newOrder(q)
    const [item] = await q(`select id from order_items where order_id = $1`, [o.orderId])
    const items = JSON.stringify([{ id: item.id, person_id: o.personId, garment_type_id: o.shirt, qty: 1, rate_paise: 80000, values: { [o.chest]: { v: 33.5, loose: false } } }])
    const edit = (fixed: number | null) =>
      q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb, $3, null, null)`, [o.orderId, items, fixed])

    await edit(300000)
    expect(await totals(q, o.orderId)).toMatchObject({ total_paise: 300000 })
    await edit(310000)
    expect(await totals(q, o.orderId)).toMatchObject({ total_paise: 310000 })
    await edit(null)
    expect(await totals(q, o.orderId)).toMatchObject({ total_paise: 80000 })
    await expect(edit(-5)).rejects.toThrow(/bad_total/)
  })
})

it('an edit that leaves out the fixed total is refused, not read as "clear it"', async () => {
  await withUser({ member: true }, async (q) => {
    const base = await newOrder(q)
    const [row] = await createWithFixedTotal(q, base, 250000)
    const [item] = await q(`select id from order_items where order_id = $1`, [row.order_id])
    const items = JSON.stringify([{ id: item.id, person_id: base.personId, garment_type_id: base.shirt, qty: 3, rate_paise: 0, values: null }])

    // Six arguments, as a caller that predates one-total orders would send.
    await expect(q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb)`, [row.order_id, items])).rejects.toThrow(
      /does not exist/,
    )
    expect(await totals(q, row.order_id)).toMatchObject({ total_paise: 250000 })
  })
})
