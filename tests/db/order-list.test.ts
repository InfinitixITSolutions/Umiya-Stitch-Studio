import { randomUUID } from 'node:crypto'
import type { DB } from '@/server/db'
import { listDueOrders, listOrders } from '@/server/orders'
import { withUser, type Q } from './helpers'

// The dev database keeps rows created by e2e runs, so every test uses its own random names and numbers.
const randomDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('')
const randomMobile = () => `9${randomDigits(9)}`
const token = () => Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('')

/** The app's database handle, backed by the test transaction (which is always rolled back). */
const dbOver = (q: Q) => ({ userId: null, query: (sql: string, params?: unknown[]) => q(sql, params) }) as unknown as DB

async function customer(q: Q, name: string) {
  const [c] = await q(`select * from create_customer($1, $2, null)`, [randomMobile(), name])
  return { accountId: c.account_id as string, personId: c.person_id as string }
}

async function order(q: Q, who: { accountId: string; personId: string }, rate = 50000, advance = 0) {
  const [{ id: shirt }] = await q(`select id from garment_types where name = 'Shirt'`)
  const items = [{ person_id: who.personId, garment_type_id: shirt, qty: 1, rate_paise: rate, values: null }]
  const [o] = await q(
    `select * from create_order($1, $2, '2026-12-03', '2026-12-10', 0, '', $3::jsonb, $4, 'cash', null)`,
    [randomUUID(), who.accountId, JSON.stringify(items), advance],
  )
  return { orderId: o.order_id as string, slipNo: o.slip_no as number }
}

const setStatus = (q: Q, orderId: string, ...statuses: string[]) =>
  statuses.reduce((chain, status) => chain.then(() => q(`select set_order_status($1, $2)`, [orderId, status])), Promise.resolve<unknown>(null))

/** One customer with a booked, a ready, a delivered and a cancelled order, oldest first. */
async function fourOrders(q: Q) {
  const who = await customer(q, `Orders Page ${token()}`)
  const booked = await order(q, who)
  const ready = await order(q, who)
  const delivered = await order(q, who)
  const cancelled = await order(q, who)
  await setStatus(q, ready.orderId, 'ready')
  await setStatus(q, delivered.orderId, 'ready', 'delivered')
  await setStatus(q, cancelled.orderId, 'cancelled')
  return { who, booked, ready, delivered, cancelled }
}

const ids = (list: { orders: { orderId: string }[] }) => list.orders.map((o) => o.orderId)

describe('listOrders', () => {
  it('shows every status under All, newest slip first', async () => {
    await withUser({ member: true }, async (q) => {
      const o = await fourOrders(q)
      const list = await listOrders(dbOver(q), 'all', 1500)

      // The four just made are the newest, so they lead the list, newest first.
      expect(ids(list).slice(0, 4)).toEqual([o.cancelled.orderId, o.delivered.orderId, o.ready.orderId, o.booked.orderId])
      expect(list.orders.slice(0, 4).map((row) => row.status)).toEqual(['cancelled', 'delivered', 'ready', 'booked'])
    })
  })

  it('keeps each filter to its own statuses', async () => {
    await withUser({ member: true }, async (q) => {
      const o = await fourOrders(q)
      const db = dbOver(q)

      const open = await listOrders(db, 'open', 1500)
      expect(ids(open)).toEqual(expect.arrayContaining([o.booked.orderId, o.ready.orderId]))
      expect(ids(open)).not.toContain(o.delivered.orderId)
      expect(ids(open)).not.toContain(o.cancelled.orderId)
      expect(open.orders.every((row) => row.status === 'booked' || row.status === 'ready')).toBe(true)

      const delivered = await listOrders(db, 'delivered', 1500)
      expect(ids(delivered)).toContain(o.delivered.orderId)
      expect(ids(delivered)).not.toContain(o.booked.orderId)
      expect(delivered.orders.every((row) => row.status === 'delivered')).toBe(true)

      const cancelled = await listOrders(db, 'cancelled', 1500)
      expect(ids(cancelled)).toContain(o.cancelled.orderId)
      expect(cancelled.orders.every((row) => row.status === 'cancelled')).toBe(true)
    })
  })

  it('gives what a row needs: slip, who, dates, status and what is left to pay', async () => {
    await withUser({ member: true }, async (q) => {
      const o = await fourOrders(q)
      const row = (await listOrders(dbOver(q), 'delivered', 1500)).orders.find((r) => r.orderId === o.delivered.orderId)

      expect(row).toMatchObject({
        orderId: o.delivered.orderId,
        slipNo: o.delivered.slipNo,
        accountId: o.who.accountId,
        names: [expect.stringMatching(/^Orders Page /)],
        bookingDate: '2026-12-03',
        deliveryDate: '2026-12-10',
        status: 'delivered',
        totalPaise: 50000,
        paidPaise: 0,
      })
      expect(row?.mobile).toMatch(/^\d{10}$/)
    })
  })

  it('gives the total and what was paid, so an order with no price is not taken for a paid one', async () => {
    await withUser({ member: true }, async (q) => {
      const who = await customer(q, `Unpriced ${token()}`)
      const o = await order(q, who, 0, 50000)
      const db = dbOver(q)

      expect((await listOrders(db, 'all', 1500)).orders.find((r) => r.orderId === o.orderId)).toMatchObject({ totalPaise: 0, paidPaise: 50000 })
      expect((await listDueOrders(db)).find((r) => r.orderId === o.orderId)).toMatchObject({ totalPaise: 0, paidPaise: 50000 })
    })
  })

  it('lists a delivered order that the home screen no longer shows', async () => {
    await withUser({ member: true }, async (q) => {
      const o = await fourOrders(q)
      const due = await q(`select order_id from due_orders`)
      expect(due.map((r) => r.order_id)).not.toContain(o.delivered.orderId)
      expect(ids(await listOrders(dbOver(q), 'all', 1500))).toContain(o.delivered.orderId)
    })
  })

  it('names every person on the order once', async () => {
    await withUser({ member: true }, async (q) => {
      const who = await customer(q, `Family ${token()}`)
      const [son] = await q(`select * from add_person($1, 'Son Name')`, [who.accountId])
      const [{ id: shirt }] = await q(`select id from garment_types where name = 'Shirt'`)
      const items = [who.personId, son.person_id, son.person_id].map((personId) => ({
        person_id: personId,
        garment_type_id: shirt,
        qty: 1,
        rate_paise: 100,
        values: null,
      }))
      const [o] = await q(`select * from create_order($1, $2, '2026-12-03', '2026-12-10', 0, '', $3::jsonb, 0, 'cash', null)`, [
        randomUUID(),
        who.accountId,
        JSON.stringify(items),
      ])
      const row = (await listOrders(dbOver(q), 'all', 1500)).orders.find((r) => r.orderId === o.order_id)
      // Three items, two people: each is named once, in name order.
      expect(row?.names).toEqual([expect.stringMatching(/^Family /), 'Son Name'])
    })
  })

  it('returns one page and says whether there is more', async () => {
    await withUser({ member: true }, async (q) => {
      const o = await fourOrders(q)
      const db = dbOver(q)
      const [{ n }] = await q<{ n: number }>(`select count(*)::int as n from orders`)

      const first = await listOrders(db, 'all', 2)
      expect(first.orders).toHaveLength(2)
      expect(first.hasMore).toBe(true)
      // Newest first: the two newest orders are the cancelled one and the delivered one.
      expect(ids(first)).toEqual([o.cancelled.orderId, o.delivered.orderId])

      const exact = await listOrders(db, 'all', n)
      expect(exact.orders).toHaveLength(n)
      expect(exact.hasMore).toBe(false)

      const oneShort = await listOrders(db, 'all', n - 1)
      expect(oneShort.orders).toHaveLength(n - 1)
      expect(oneShort.hasMore).toBe(true)
    })
  })
})
