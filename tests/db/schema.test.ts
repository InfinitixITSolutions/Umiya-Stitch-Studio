import { withUser } from './helpers'

it('seeds garments and fields in shop order', async () => {
  await withUser({ member: true }, async (q) => {
    // Only what is in use: the e2e tests add fields in Settings (and archive them again).
    const g = await q<{ name: string }>('select name from garment_types where archived_at is null order by sort_order')
    expect(g.map((r) => r.name)).toEqual(['Shirt', 'Pant', 'Blazer', 'Koti', 'Kurta', 'Jodhpuri', 'Indo-western', 'Safari'])
    const fields = async (name: string) => (await q<{ label: string }>(
      `select f.label from measurement_fields f join garment_types g on g.id = f.garment_type_id
       where g.name = $1 and f.archived_at is null order by f.sort_order`, [name])).map((r) => r.label)
    expect(await fields('Pant')).toEqual(['Length', 'Waist', 'Seat', 'Thigh', 'Knee', 'Bottom', 'Rise'])
    expect(await fields('Shirt')).toEqual(['Length', 'Shoulder', 'Sleeve', 'Chest', 'Stomach', 'Seat', 'Collar'])
    expect(await fields('Koti')).toEqual(['Length'])
    const [s] = await q('select * from shop_settings')
    expect(s.next_slip_start).toBe(1745)
    expect(s.print_enabled).toBe(false)
    expect(s.share_enabled).toBe(false)
  })
})

it('enforces mobile format and uniqueness', async () => {
  await withUser({ member: true }, async (q) => {
    await expect(q(`insert into accounts(mobile) values ('12345')`)).rejects.toThrow(/check/)
    await q(`insert into accounts(mobile) values ('9825099999')`)
    await expect(q(`insert into accounts(mobile) values ('9825099999')`)).rejects.toThrow(/duplicate key/)
  })
})

it('prices each item unless the shop chooses one total per order', async () => {
  await withUser({ member: true }, async (q) => {
    const [s] = await q('select pricing_mode from shop_settings')
    expect(s.pricing_mode).toBe('item')
    await q(`update shop_settings set pricing_mode = 'total'`)
    expect((await q('select pricing_mode from shop_settings'))[0].pricing_mode).toBe('total')
    await expect(q(`update shop_settings set pricing_mode = 'weekly'`)).rejects.toThrow(/check/)
  })
})
