import { withUser, type Q } from './helpers'

const activeGarments = (q: Q) => q<{ id: string; name: string; sort_order: number }>(
  `select id, name, sort_order from garment_types where archived_at is null order by sort_order, name`,
)
const fieldsOf = (q: Q, garmentId: string) => q<{ id: string; label: string; field_type: string; choices: string[] | null }>(
  `select id, label, field_type, choices from measurement_fields where garment_type_id = $1 and archived_at is null order by sort_order, label`,
  [garmentId],
)
const shirt = async (q: Q) => (await q<{ id: string }>(`select id from garment_types where name = 'Shirt'`))[0].id

it('reorders garments by array position', async () => {
  await withUser({ member: true }, async (q) => {
    const before = await activeGarments(q)
    await q(`select reorder_garments($1::uuid[])`, [before.map((garment) => garment.id).reverse()])
    const after = await activeGarments(q)
    expect(after.map((garment) => garment.name)).toEqual(before.map((garment) => garment.name).reverse())
    await expect(q(`select reorder_garments($1::uuid[])`, [[before[0].id, before[0].id]])).rejects.toThrow(/bad_order/)
  })
})

it('reorders the fields of one garment, leaving other garments alone', async () => {
  await withUser({ member: true }, async (q) => {
    const shirtId = await shirt(q)
    const before = await fieldsOf(q, shirtId)
    const pant = (await activeGarments(q)).find((garment) => garment.name === 'Pant')!
    const pantBefore = await fieldsOf(q, pant.id)
    await q(`select reorder_fields($1, $2::uuid[])`, [shirtId, [...before.map((field) => field.id).reverse(), pantBefore[0].id]])
    expect((await fieldsOf(q, shirtId)).map((field) => field.label)).toEqual(before.map((field) => field.label).reverse())
    expect(await fieldsOf(q, pant.id)).toEqual(pantBefore)
  })
})

it('adds a garment at the end, and refuses a name already in use', async () => {
  await withUser({ member: true }, async (q) => {
    const [{ add_garment: id }] = await q(`select add_garment('  Sherwani ')`)
    const garments = await activeGarments(q)
    expect(garments.at(-1)).toMatchObject({ id, name: 'Sherwani' })
    await expect(q(`select add_garment('shirt')`)).rejects.toThrow(/name_taken/)
    await expect(q(`select add_garment('   ')`)).rejects.toThrow(/name_required/)
    // An archived garment's name is free again.
    await q(`update garment_types set archived_at = now() where id = $1`, [id])
    await q(`select add_garment('Sherwani')`)
  })
})

it('adds fields, a choice field with its options', async () => {
  await withUser({ member: true }, async (q) => {
    const [{ add_garment: garmentId }] = await q(`select add_garment('Test Sherwani')`)
    await q(`select add_field($1, ' Length ', 'number', null)`, [garmentId])
    await expect(q(`select add_field($1, 'Collar', 'choice', '{}')`, [garmentId])).rejects.toThrow(/choices_required/)
    await q(`select add_field($1, 'Collar', 'choice', '{Chinese,Round}')`, [garmentId])
    await expect(q(`select add_field($1, 'length', 'text', null)`, [garmentId])).rejects.toThrow(/label_taken/)
    await expect(q(`select add_field($1, '', 'text', null)`, [garmentId])).rejects.toThrow(/label_required/)
    expect(await fieldsOf(q, garmentId)).toMatchObject([
      { label: 'Length', field_type: 'number', choices: null },
      { label: 'Collar', field_type: 'choice', choices: ['Chinese', 'Round'] },
    ])
  })
})

it("changes a field's type only while no saved measurements use it", async () => {
  await withUser({ member: true }, async (q) => {
    const shirtId = await shirt(q)
    const [{ id: chest }] = await q(`select id from measurement_fields where garment_type_id = $1 and label = 'Chest'`, [shirtId])
    const [customer] = await q(`select * from create_customer('9825011120', 'Settings Test')`)
    await q(`select save_measurements($1, $2, jsonb_build_object($3::text, '{"v":33.5,"loose":false}'::jsonb))`, [customer.person_id, shirtId, chest])

    expect((await q(`select fields_in_use($1) as ids`, [shirtId]))[0].ids).toContain(chest)
    await expect(q(`select update_field($1, 'Chest', 'text', null)`, [chest])).rejects.toThrow(/type_in_use/)
    await q(`select update_field($1, 'Chest (round)', 'number', null)`, [chest])

    const [{ add_field: fit }] = await q(`select add_field($1, 'Fit', 'text', null)`, [shirtId])
    await q(`select update_field($1, 'Fit', 'choice', '{Slim,Regular}')`, [fit])
    const fields = await fieldsOf(q, shirtId)
    expect(fields.find((field) => field.id === chest)?.label).toBe('Chest (round)')
    expect(fields.find((field) => field.id === fit)).toMatchObject({ field_type: 'choice', choices: ['Slim', 'Regular'] })
  })
})

it('prints on A5 with large text until the shop picks something else, and takes only the papers it knows', async () => {
  await withUser({ member: true }, async (q) => {
    const [row] = await q(`select column_name, column_default from information_schema.columns
      where table_name = 'shop_settings' and column_name = 'slip_paper'`)
    expect(row?.column_default).toContain('a5')
    const [size] = await q(`select column_default from information_schema.columns
      where table_name = 'shop_settings' and column_name = 'slip_text_size'`)
    expect(size?.column_default).toContain('large')
    await q(`update shop_settings set slip_paper = '80mm', slip_text_size = 'xlarge'`)
    await expect(q(`update shop_settings set slip_paper = '70mm'`)).rejects.toThrow(/check/)
    await expect(q(`update shop_settings set slip_text_size = 'huge'`)).rejects.toThrow(/check/)
  })
})

it('books orders the detailed way until the shop picks Simple, and takes only the flows it knows', async () => {
  await withUser({ member: true }, async (q) => {
    const [row] = await q(`select column_default from information_schema.columns
      where table_name = 'shop_settings' and column_name = 'order_flow'`)
    expect(row?.column_default).toContain('detailed')
    await q(`update shop_settings set order_flow = 'simple'`)
    await expect(q(`update shop_settings set order_flow = 'quick'`)).rejects.toThrow(/check/)
  })
})
