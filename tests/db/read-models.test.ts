import { randomUUID } from 'node:crypto'
import { withUser, type Q } from './helpers'

// The dev database keeps rows created by e2e runs, so every test uses its own random names and numbers.
const randomDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('')
const randomMobile = () => `9${randomDigits(9)}`
const token = () => Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('')

type Row = {
  person_id: string
  account_id: string
  name: string
  mobile: string
  alt_mobile: string | null
  customer_no: number
  last_slip_no: number | null
  last_order_date: string | null
}

const search = (q: Q, kind: 'digits' | 'text', value: string, limit = 8) =>
  q<Row>(`select * from search_customers($1, $2, $3)`, [kind, value, limit])

async function customer(q: Q, name: string, mobile = randomMobile(), alt: string | null = null) {
  const [c] = await q(`select * from create_customer($1, $2, $3)`, [mobile, name, alt])
  return { accountId: c.account_id as string, personId: c.person_id as string, mobile, alt }
}

async function order(q: Q, accountId: string, personIds: string[], opts: { booking?: string; delivery?: string } = {}) {
  const [{ id: shirt }] = await q(`select id from garment_types where name = 'Shirt'`)
  const items = personIds.map((pid) => ({ person_id: pid, garment_type_id: shirt, qty: 1, rate_paise: 50000, values: null }))
  const [o] = await q(
    `select * from create_order($1, $2, $3, $4, 0, '', $5::jsonb, 0, 'cash')`,
    [randomUUID(), accountId, opts.booking ?? '2026-12-03', opts.delivery ?? '2026-12-10', JSON.stringify(items)],
  )
  return { orderId: o.order_id as string, slipNo: o.slip_no as number }
}

it('finds by part of mobile, alt mobile, and slip number', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await customer(q, `Mobile Match ${token()}`, randomMobile(), randomMobile())
    const ids = (rows: Row[]) => rows.map((r) => r.person_id)

    expect(ids(await search(q, 'digits', a.mobile.slice(3, 8), 50))).toContain(a.personId)
    expect(ids(await search(q, 'digits', a.alt!.slice(2, 9), 50))).toContain(a.personId)
    // A full mobile number is an exact match and comes first.
    expect((await search(q, 'digits', a.mobile))[0].person_id).toBe(a.personId)

    const [son] = await q(`select * from add_person($1, 'Slip Son')`, [a.accountId])
    const o = await order(q, a.accountId, [a.personId, son.person_id])
    const rows = await search(q, 'digits', String(o.slipNo))
    expect(ids(rows.slice(0, 2)).sort()).toEqual([a.personId, son.person_id].sort())
  })
})

it('finds by name, case-insensitive', async () => {
  await withUser({ member: true }, async (q) => {
    const t = token()
    const a = await customer(q, `Maitray Upadhyay ${t}`)
    const rows = await search(q, 'text', `mAiTrAy uPaDhYaY ${t.toUpperCase()}`)
    expect(rows.map((r) => r.person_id)).toEqual([a.personId])
    expect(rows[0]).toMatchObject({ name: `Maitray Upadhyay ${t}`, mobile: a.mobile, last_slip_no: null })
  })
})

it('treats % _ and quotes as plain text', async () => {
  await withUser({ member: true }, async (q) => {
    const t = token()
    const underscore = await customer(q, `${t}A_B Test`)
    await customer(q, `${t}AXB Test`)
    expect((await search(q, 'text', `${t}A_B`)).map((r) => r.person_id)).toEqual([underscore.personId])
    expect(await search(q, 'text', '%')).toHaveLength(0)
    expect(await search(q, 'text', '\\')).toHaveLength(0)
    await expect(search(q, 'text', "O'Brien")).resolves.toBeInstanceOf(Array)
  })
})

it('returns last slip and date per person', async () => {
  await withUser({ member: true }, async (q) => {
    const t = token()
    const a = await customer(q, `Last Order ${t}`)
    await order(q, a.accountId, [a.personId], { booking: '2026-12-01', delivery: '2026-12-05' })
    const newer = await order(q, a.accountId, [a.personId], { booking: '2026-12-03', delivery: '2026-12-08' })
    const [row] = await search(q, 'text', `Last Order ${t}`)
    expect(row.last_slip_no).toBe(newer.slipNo)
    expect(row.last_order_date).toBe('2026-12-03')
  })
})

it('limits results to 8', async () => {
  await withUser({ member: true }, async (q) => {
    const t = token()
    const a = await customer(q, `Same Name ${t}`)
    for (let i = 0; i < 9; i++) await q(`select * from add_person($1, $2)`, [a.accountId, `Same Name ${t}`])
    expect(await search(q, 'text', `Same Name ${t}`)).toHaveLength(8)
  })
})

it('leaves out archived people', async () => {
  await withUser({ member: true }, async (q) => {
    const t = token()
    const a = await customer(q, `Archived ${t}`)
    await q(`update people set archived_at = now() where id = $1`, [a.personId])
    expect(await search(q, 'text', `Archived ${t}`)).toHaveLength(0)
  })
})

it('person_orders has one row per person per order', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await customer(q, `Two Pieces ${token()}`)
    const o = await order(q, a.accountId, [a.personId, a.personId])
    const rows = await q(`select order_id, slip_no, status, total_paise, balance_paise from person_orders where person_id = $1`, [a.personId])
    expect(rows).toEqual([{ order_id: o.orderId, slip_no: o.slipNo, status: 'booked', total_paise: 100000, balance_paise: 100000 }])
  })
})

it('due_orders lists open orders by delivery date with balance', async () => {
  await withUser({ member: true }, async (q) => {
    const name = `Due ${token()}`
    const a = await customer(q, name)
    const later = await order(q, a.accountId, [a.personId], { delivery: '2026-12-20' })
    const sooner = await order(q, a.accountId, [a.personId], { delivery: '2026-12-15' })
    const done = await order(q, a.accountId, [a.personId], { booking: '2026-11-25', delivery: '2026-12-01' })
    await q(`select set_order_status($1, 'delivered')`, [done.orderId])

    const rows = await q(
      `select order_id, slip_no, mobile, names, delivery_date, status, balance_paise
       from due_orders where account_id = $1 order by delivery_date, slip_no`,
      [a.accountId],
    )
    expect(rows.map((r) => r.order_id)).toEqual([sooner.orderId, later.orderId])
    expect(rows[0]).toMatchObject({ mobile: a.mobile, names: [name], delivery_date: '2026-12-15', status: 'booked', balance_paise: 50000 })
  })
})
