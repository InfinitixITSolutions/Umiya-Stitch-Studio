import { withUser } from './helpers'
const shirtId = `(select id from garment_types where name='Shirt')`
const field = (label: string) => `(select f.id from measurement_fields f join garment_types g on g.id=f.garment_type_id where g.name='Shirt' and f.label='${label}')`

it('creates a customer and family members with their own numbers', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011111','Maitray Upadhyay')`)
    const [b] = await q(`select * from add_person($1,'Rushi Upadhyay')`, [a.account_id])
    expect(b.customer_no).toBeGreaterThan(a.customer_no)
    await expect(q(`select * from create_customer('9825011111','Someone')`)).rejects.toThrow(/mobile_exists/)
  })
})

it('keeps measurement history and returns the latest as current', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011112','Test One')`)
    const [{ id: chest }] = await q(`select ${field('Chest')} as id`)
    await q(`select save_measurements($1, ${shirtId}, jsonb_build_object($2::text, '{"v":33.5,"loose":false}'::jsonb))`, [a.person_id, chest])
    await q(`select save_measurements($1, ${shirtId}, jsonb_build_object($2::text, '{"v":34,"loose":true}'::jsonb))`, [a.person_id, chest])
    const cur = await q(`select values from person_current_measurements where person_id=$1`, [a.person_id])
    expect(cur).toHaveLength(1)
    expect(cur[0].values[chest]).toEqual({ v: 34, loose: true })
    expect(await q(`select 1 from measurement_sets where person_id=$1`, [a.person_id])).toHaveLength(2)
  })
})

it('rejects values for fields of another garment', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011113','Test Two')`)
    await expect(q(`select save_measurements($1, ${shirtId}, '{"00000000-0000-0000-0000-000000000000":{"v":1,"loose":false}}')`, [a.person_id]))
      .rejects.toThrow(/unknown_field/)
  })
})

it('moves a person to a new or existing mobile', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011114','Father')`)
    const [son] = await q(`select * from add_person($1,'Son')`, [a.account_id])
    const [{ move_person: newAcc }] = await q(`select move_person($1,'9825011115')`, [son.person_id])
    expect(newAcc).not.toBe(a.account_id)
    const [{ move_person: back }] = await q(`select move_person($1,'9825011114')`, [son.person_id])
    expect(back).toBe(a.account_id)
  })
})

// Beyond the plan: the function checks that guard data quality.
it('rejects malformed measurement values and bad input', async () => {
  await withUser({ member: true }, async (q) => {
    const [a] = await q(`select * from create_customer('9825011116','Test Three')`)
    const [{ id: chest }] = await q(`select ${field('Chest')} as id`)
    const save = (value: string) =>
      q(`select save_measurements($1, ${shirtId}, jsonb_build_object($2::text, $3::jsonb))`, [a.person_id, chest, value])
    await expect(save('{"v":33.3,"loose":false}')).rejects.toThrow(/bad_value/)
    await expect(save('{"v":0,"loose":false}')).rejects.toThrow(/bad_value/)
    await expect(save('{"t":"wide"}')).rejects.toThrow(/bad_value/)
    await expect(q(`select save_measurements($1, ${shirtId}, '{}')`, [a.person_id])).rejects.toThrow(/no_values/)
    await expect(q(`select * from create_customer('12345','Bad Mobile')`)).rejects.toThrow(/bad_mobile/)
    await expect(q(`select * from create_customer('9825011117','  ')`)).rejects.toThrow(/name_required/)
  })
})

it('does nothing for a signed-in user who is not a shop member', async () => {
  await withUser({ member: false }, async (q) => {
    await expect(q(`select * from create_customer('9825011118','Intruder')`)).rejects.toThrow(/row-level security/)
  })
})
