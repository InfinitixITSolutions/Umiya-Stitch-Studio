import { randomUUID } from 'node:crypto'
import { withUser, type Q } from './helpers'

const randomMobile = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`

/** Books a one-shirt order with the given tailor arguments (the last two arguments of create_order). */
async function book(q: Q, tailor: { id?: string | null; name?: string | null } = {}) {
  const [c] = await q(`select * from create_customer($1, 'Tailor Test')`, [randomMobile()])
  const [{ id: shirt }] = await q(`select id from garment_types where name = 'Shirt'`)
  const items = [{ person_id: c.person_id, garment_type_id: shirt, qty: 1, rate_paise: 80000, values: null, notes: '' }]
  const [row] = await q(
    `select * from create_order($1, $2, '2026-12-03', '2026-12-10', 0, '', $3::jsonb, 0, 'cash', null, $4, $5)`,
    [randomUUID(), c.account_id, JSON.stringify(items), tailor.id ?? null, tailor.name ?? null],
  )
  return { orderId: row.order_id as string, accountId: c.account_id as string, personId: c.person_id as string, items }
}

const tailorOf = async (q: Q, orderId: string) =>
  (await q(`select tailor_id, tailor_name from orders where id = $1`, [orderId]))[0] as { tailor_id: string | null; tailor_name: string | null }

const newTailor = async (q: Q, name: string) => (await q(`insert into tailors (name) values ($1) returning id`, [name]))[0].id as string

it('tailor names are unique ignoring case and spaces, and cannot be empty or long', async () => {
  await withUser({ member: true }, async (q) => {
    const name = `Rafiq ${randomUUID().slice(0, 8)}`
    await newTailor(q, name)
    await expect(q(`insert into tailors (name) values ($1)`, [`  ${name.toUpperCase()} `])).rejects.toThrow(/duplicate key/)
    await expect(q(`insert into tailors (name) values ('   ')`)).rejects.toThrow(/check/)
    await expect(q(`insert into tailors (name) values ($1)`, ['x'.repeat(41)])).rejects.toThrow(/check/)
  })
})

it('an order has no tailor unless one is given', async () => {
  await withUser({ member: true }, async (q) => {
    const o = await book(q)
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: null, tailor_name: null })
  })
})

it('a saved tailor is linked to the order and its name is copied', async () => {
  await withUser({ member: true }, async (q) => {
    const id = await newTailor(q, `Salim ${randomUUID().slice(0, 8)}`)
    const [{ name }] = await q(`select name from tailors where id = $1`, [id])
    // The typed name is ignored when a saved tailor is picked.
    const o = await book(q, { id, name: 'ignored' })
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: id, tailor_name: name })
  })
})

it('a one-off name is kept on the order only, not added to the list', async () => {
  await withUser({ member: true }, async (q) => {
    const before = await q(`select count(*)::int as n from tailors`)
    const o = await book(q, { name: '  Visiting Karigar ' })
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: null, tailor_name: 'Visiting Karigar' })
    expect(await q(`select count(*)::int as n from tailors`)).toEqual(before)
    // A blank one-off name means no tailor.
    expect(await tailorOf(q, (await book(q, { name: '   ' })).orderId)).toEqual({ tailor_id: null, tailor_name: null })
  })
})

it('rejects an unknown tailor and a name that is too long', async () => {
  await withUser({ member: true }, async (q) => {
    await expect(book(q, { id: randomUUID() })).rejects.toThrow(/unknown_tailor/)
    await expect(book(q, { name: 'x'.repeat(41) })).rejects.toThrow(/tailor_name_long/)
  })
})

it('deleting a tailor leaves past orders showing the name they were booked with', async () => {
  await withUser({ member: true }, async (q) => {
    const id = await newTailor(q, `Imran ${randomUUID().slice(0, 8)}`)
    const [{ name }] = await q(`select name from tailors where id = $1`, [id])
    const o = await book(q, { id })
    await q(`delete from tailors where id = $1`, [id])
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: null, tailor_name: name })
    // Renaming does not rewrite past orders either.
    const other = await newTailor(q, `Anwar ${randomUUID().slice(0, 8)}`)
    const [{ name: anwar }] = await q(`select name from tailors where id = $1`, [other])
    const p = await book(q, { id: other })
    await q(`update tailors set name = 'Anwar Renamed' where id = $1`, [other])
    expect(await tailorOf(q, p.orderId)).toEqual({ tailor_id: other, tailor_name: anwar })
  })
})

it('update_order sets, changes and clears the tailor', async () => {
  await withUser({ member: true }, async (q) => {
    const a = await newTailor(q, `Aslam ${randomUUID().slice(0, 8)}`)
    const o = await book(q)
    const edit = (tailorId: string | null, tailorName: string | null) =>
      q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb, null, $3, $4)`, [
        o.orderId,
        JSON.stringify(o.items),
        tailorId,
        tailorName,
      ])

    await edit(a, null)
    expect((await tailorOf(q, o.orderId)).tailor_id).toBe(a)
    await edit(null, 'Someone Else')
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: null, tailor_name: 'Someone Else' })
    await edit(null, null)
    expect(await tailorOf(q, o.orderId)).toEqual({ tailor_id: null, tailor_name: null })
  })
})

it('update_order refuses a caller that leaves the tailor out, so it cannot clear one by accident', async () => {
  await withUser({ member: true }, async (q) => {
    const id = await newTailor(q, `Karim ${randomUUID().slice(0, 8)}`)
    const o = await book(q, { id })
    // Seven arguments, as a caller that predates tailors would send.
    await expect(
      q(`select update_order($1, '2026-12-03', '2026-12-10', 0, '', $2::jsonb, null)`, [o.orderId, JSON.stringify(o.items)]),
    ).rejects.toThrow(/does not exist/)
    expect((await tailorOf(q, o.orderId)).tailor_id).toBe(id)
  })
})
