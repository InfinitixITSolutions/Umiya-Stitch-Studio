import type { GarmentDef } from '@/lib/measurement-values'
import {
  buildOrderInput,
  cardChanged,
  clearDraft,
  draftKey,
  draftTotals,
  emptyDraft,
  groupKey,
  itemsStepErrors,
  loadDraft,
  matchPricing,
  paymentStepErrors,
  saveDraft,
  type DraftItem,
  type OrderDraft,
} from '@/lib/order-draft'
import { computeTotals, orderInputSchema, paymentInputSchema, type OrderInput, type OrderItemInput } from '@/lib/order-schema'

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const OTHER_ACCOUNT = 'a0000000-0000-4000-8000-000000000002'
const PERSON = 'b0000000-0000-4000-8000-000000000001'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const SHOULDER = 'd0000000-0000-4000-8000-000000000002'
const OLD_FIELD = 'd0000000-0000-4000-8000-000000000009'

const item: OrderItemInput = {
  personId: PERSON,
  garmentTypeId: SHIRT,
  itemName: null,
  qty: 1,
  ratePaise: 80000,
  values: null,
  notes: '',
}

const validInput: OrderInput = {
  clientRef: 'e0000000-0000-4000-8000-000000000001',
  accountId: ACCOUNT,
  bookingDate: '2026-12-03',
  deliveryDate: '2026-12-10',
  adjustmentPaise: 0,
  fixedTotalPaise: null,
  tailorId: null,
  tailorName: null,
  notes: '',
  items: [item],
  advancePaise: 0,
  advanceMethod: 'cash',
}

const garments: GarmentDef[] = [
  {
    id: SHIRT,
    name: 'Shirt',
    fields: [
      { id: CHEST, label: 'Chest', type: 'number', choices: null },
      { id: SHOULDER, label: 'Shoulder', type: 'number', choices: null },
    ],
  },
]

const shirtItem: DraftItem = { key: 'k1', personId: PERSON, garmentTypeId: SHIRT, itemName: '', qty: 2, ratePaise: 80000, notes: '' }
const otherItem: DraftItem = { key: 'k2', personId: PERSON, garmentTypeId: null, itemName: 'Alteration', qty: 1, ratePaise: 15000, notes: '' }

function draftWith(patch: Partial<OrderDraft>): OrderDraft {
  return { ...emptyDraft(ACCOUNT), ...patch }
}

describe('computeTotals', () => {
  it('computes totals', () => {
    expect(computeTotals([{ qty: 2, ratePaise: 80000 }, { qty: 1, ratePaise: 120000 }], -10000, 100000)).toEqual({
      itemsPaise: 280000,
      totalPaise: 270000,
      balancePaise: 170000,
    })
  })
})

describe('orderInputSchema', () => {
  it('accepts a valid order, with an "Other" line that has a name', () => {
    const other: OrderItemInput = { ...item, garmentTypeId: null, itemName: 'Alteration', ratePaise: 15000 }
    expect(orderInputSchema.safeParse({ ...validInput, items: [item, other] }).success).toBe(true)
  })

  it.each([
    [{ items: [] }, 'Add at least one garment'],
    [{ deliveryDate: '2026-12-01', bookingDate: '2026-12-03' }, "Delivery date can't be before booking date"],
    [{ items: [{ ...item, qty: 0 }] }, 'Quantity must be at least 1'],
    [{ items: [{ ...item, garmentTypeId: null, itemName: '' }] }, 'Name the item, e.g. Alteration'],
    [{ adjustmentPaise: -90000 }, "The discount can't be more than the items total"],
  ])('schema rejects %o', (patch, message) => {
    const result = orderInputSchema.safeParse({ ...validInput, ...patch })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toContain(message)
  })
})

describe('drafts', () => {
  beforeEach(() => localStorage.clear())

  it('draft round-trips and clears', () => {
    const draft = draftWith({
      step: 3,
      items: [shirtItem, otherItem],
      measureTexts: { [groupKey(PERSON, SHIRT)]: { [CHEST]: '33½', [SHOULDER]: '' } },
      deliveryDate: '2026-12-10',
      advancePaise: 100000,
      advanceMethod: 'upi',
    })
    saveDraft(ACCOUNT, draft)
    expect(localStorage.getItem(`umiya:order-draft:${ACCOUNT}:v1`)).not.toBeNull()
    expect(draftKey(ACCOUNT)).toBe(`umiya:order-draft:${ACCOUNT}:v1`)
    expect(loadDraft(ACCOUNT)).toEqual(draft)

    clearDraft(ACCOUNT)
    expect(loadDraft(ACCOUNT)).toBeNull()
  })

  it('ignores a damaged draft or one for another customer', () => {
    localStorage.setItem(draftKey(ACCOUNT), '{not json')
    expect(loadDraft(ACCOUNT)).toBeNull()

    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify({ ...emptyDraft(ACCOUNT), items: 'nope' }))
    expect(loadDraft(ACCOUNT)).toBeNull()

    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(emptyDraft(OTHER_ACCOUNT)))
    expect(loadDraft(ACCOUNT)).toBeNull()
  })

  it('makes a new client reference for every new draft', () => {
    const first = emptyDraft(ACCOUNT).clientRef
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(emptyDraft(ACCOUNT).clientRef).not.toBe(first)
  })
})

describe('step checks', () => {
  it('asks for a garment and names, but not rates, before measurements', () => {
    expect(itemsStepErrors(draftWith({}))).toEqual({ items: 'Add at least one garment' })
    expect(itemsStepErrors(draftWith({ items: [{ ...shirtItem, ratePaise: null }, { ...otherItem, itemName: '  ' }] }))).toEqual({
      'items.1.itemName': 'Name the item, e.g. Alteration',
    })
    expect(itemsStepErrors(draftWith({ items: [shirtItem, otherItem] }))).toEqual({})
  })

  it('asks for a delivery date on or after booking, and a discount within the total', () => {
    const today = '2026-12-03'
    expect(paymentStepErrors(draftWith({ items: [shirtItem] }), today)).toEqual({ deliveryDate: 'Choose the delivery date' })
    expect(paymentStepErrors(draftWith({ items: [shirtItem], deliveryDate: '2026-12-02' }), today)).toEqual({
      deliveryDate: "Delivery date can't be before booking date",
    })
    expect(
      paymentStepErrors(draftWith({ items: [shirtItem], deliveryDate: '2026-12-10', adjustmentPaise: 170000 }), today),
    ).toEqual({ adjustmentPaise: "The discount can't be more than the items total" })
    expect(
      paymentStepErrors(
        draftWith({ items: [shirtItem], deliveryDate: '2026-12-10', adjustment: 'extra', adjustmentPaise: 170000 }),
        today,
      ),
    ).toEqual({})
  })
})

describe('measurement cards', () => {
  it('counts a card as changed only when a value differs', () => {
    const fields = garments[0].fields
    const start = { [CHEST]: '33½', [SHOULDER]: '' }
    expect(cardChanged(fields, { [CHEST]: '33.5', [SHOULDER]: ' ' }, start)).toBe(false)
    expect(cardChanged(fields, { [CHEST]: '34', [SHOULDER]: '' }, start)).toBe(true)
    expect(cardChanged(fields, { [CHEST]: '33½', [SHOULDER]: '18' }, start)).toBe(true)
  })
})

describe('buildOrderInput', () => {
  const baselines = { [groupKey(PERSON, SHIRT)]: { [CHEST]: { v: 33.5, loose: false }, [OLD_FIELD]: { v: 7, loose: false } } }

  it('uses the measurements a card starts from when nothing was typed', () => {
    const input = buildOrderInput(draftWith({ items: [shirtItem], deliveryDate: '2026-12-10' }), {
      garments,
      baselines,
      today: '2026-12-03',
      keepHiddenValues: false,
    })
    expect(input).toMatchObject({ accountId: ACCOUNT, bookingDate: '2026-12-03', deliveryDate: '2026-12-10', adjustmentPaise: 0 })
    expect(input.items).toEqual([
      { personId: PERSON, garmentTypeId: SHIRT, itemName: null, qty: 2, ratePaise: 80000, values: { [CHEST]: { v: 33.5, loose: false } }, notes: '' },
    ])
  })

  it('uses typed measurements, signs a discount, and names "Other" lines', () => {
    const draft = draftWith({
      items: [shirtItem, { ...otherItem, itemName: '  Alteration ' }],
      measureTexts: { [groupKey(PERSON, SHIRT)]: { [CHEST]: '34+', [SHOULDER]: '18' } },
      bookingDate: '2026-12-01',
      deliveryDate: '2026-12-10',
      adjustmentPaise: 5000,
      advancePaise: 50000,
      advanceMethod: 'upi',
      notes: ' Urgent ',
    })
    const input = buildOrderInput(draft, { garments, baselines, today: '2026-12-03', keepHiddenValues: false })
    expect(input).toMatchObject({ bookingDate: '2026-12-01', adjustmentPaise: -5000, advancePaise: 50000, advanceMethod: 'upi', notes: 'Urgent' })
    expect(input.items[0].values).toEqual({ [CHEST]: { v: 34, loose: true }, [SHOULDER]: { v: 18, loose: false } })
    expect(input.items[1]).toMatchObject({ garmentTypeId: null, itemName: 'Alteration', values: null })
    expect(orderInputSchema.safeParse(input).success).toBe(true)
  })

  it('keeps values of fields no longer in use when editing an order', () => {
    const draft = draftWith({ items: [{ ...shirtItem, id: 'f0000000-0000-4000-8000-000000000001' }], deliveryDate: '2026-12-10' })
    const input = buildOrderInput(draft, { garments, baselines, today: '2026-12-03', keepHiddenValues: true })
    expect(input.items[0]).toMatchObject({
      id: 'f0000000-0000-4000-8000-000000000001',
      values: { [CHEST]: { v: 33.5, loose: false }, [OLD_FIELD]: { v: 7, loose: false } },
    })
  })

  it('sends no values for a garment nobody measured', () => {
    const input = buildOrderInput(draftWith({ items: [shirtItem], deliveryDate: '2026-12-10' }), {
      garments,
      baselines: {},
      today: '2026-12-03',
      keepHiddenValues: false,
    })
    expect(input.items[0].values).toBeNull()
  })
})

describe('paymentInputSchema', () => {
  const today = '2026-12-04'
  const payment = { amountPaise: 50000, method: 'upi', paidOn: today, note: ' paid by his brother ' }

  it('accepts a payment made today or earlier, trimming the note', () => {
    expect(paymentInputSchema(today).parse(payment)).toEqual({ ...payment, note: 'paid by his brother' })
    expect(paymentInputSchema(today).safeParse({ ...payment, paidOn: '2026-11-30' }).success).toBe(true)
  })

  it.each([
    ['no amount', { amountPaise: null }, 'amountPaise', 'Enter the amount paid'],
    ['a zero amount', { amountPaise: 0 }, 'amountPaise', 'Enter the amount paid'],
    ['a date after today', { paidOn: '2026-12-05' }, 'paidOn', "The date can't be in the future"],
    ['no date', { paidOn: '' }, 'paidOn', 'Choose the date it was paid'],
    ['an unknown method', { method: 'card' }, 'method', undefined],
  ])('rejects %s', (_name, change, path, message) => {
    const result = paymentInputSchema(today).safeParse({ ...payment, ...change })
    expect(result.success).toBe(false)
    const issue = result.error?.issues.find((candidate) => candidate.path[0] === path)
    expect(issue).toBeDefined()
    if (message) expect(issue?.message).toBe(message)
  })
})

describe('one total for the whole order', () => {
  const unpricedItem: OrderItemInput = { ...item, qty: 3, ratePaise: 0 }

  it('a fixed total replaces the items and adjustment in the totals', () => {
    expect(computeTotals([{ qty: 3, ratePaise: 0 }], 0, 100000, 250000)).toEqual({ itemsPaise: 0, totalPaise: 250000, balancePaise: 150000 })
    expect(computeTotals([{ qty: 2, ratePaise: 80000 }], -10000, 0, null)).toMatchObject({ totalPaise: 150000 })
  })

  it('the schema takes a fixed total on items with no rate, and null when there is none', () => {
    expect(orderInputSchema.safeParse({ ...validInput, items: [unpricedItem], fixedTotalPaise: 250000 }).success).toBe(true)
    const without: Partial<OrderInput> = { ...validInput }
    delete without.fixedTotalPaise
    const parsed = orderInputSchema.safeParse(without)
    expect(parsed.success && parsed.data.fixedTotalPaise).toBeNull()
  })

  it.each([
    [-1, 'Enter the amount in rupees'],
    [1_000_000_001, 'This total is too large. Check the rates.'],
  ])('the schema rejects a fixed total of %i', (fixedTotalPaise, message) => {
    const result = orderInputSchema.safeParse({ ...validInput, fixedTotalPaise })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toContain(message)
  })

  it('builds the order with the typed total and no item rates in total mode', () => {
    const draft = draftWith({ items: [shirtItem, otherItem], totalPaise: 250000, adjustment: 'extra', adjustmentPaise: 5000, deliveryDate: '2026-12-10' })
    const input = buildOrderInput(draft, { garments, baselines: {}, today: '2026-12-03', keepHiddenValues: false, pricing: 'total' })
    expect(input.fixedTotalPaise).toBe(250000)
    expect(input.adjustmentPaise).toBe(0)
    expect(input.items.map((line) => line.ratePaise)).toEqual([0, 0])
  })

  it('keeps the order a one-total order when the total is left blank', () => {
    const draft = draftWith({ items: [shirtItem], deliveryDate: '2026-12-10' })
    const input = buildOrderInput(draft, { garments, baselines: {}, today: '2026-12-03', keepHiddenValues: false, pricing: 'total' })
    expect(input.fixedTotalPaise).toBe(0)
  })

  it('builds no fixed total in item mode, and keeps the rates', () => {
    const draft = draftWith({ items: [shirtItem], totalPaise: 250000, deliveryDate: '2026-12-10' })
    const input = buildOrderInput(draft, { garments, baselines: {}, today: '2026-12-03', keepHiddenValues: false, pricing: 'item' })
    expect(input.fixedTotalPaise).toBeNull()
    expect(input.items[0].ratePaise).toBe(80000)
  })

  it('shows the typed total while typing, whatever the rates', () => {
    const draft = draftWith({ items: [shirtItem], totalPaise: 250000 })
    expect(draftTotals(draft, 100000, 'total')).toEqual({ itemsPaise: 0, totalPaise: 250000, balancePaise: 150000 })
    expect(draftTotals(draft, 100000, 'item')).toMatchObject({ totalPaise: 160000 })
  })

  it('keeps the typed total in the stored draft, and opens a draft saved before totals existed', () => {
    saveDraft(ACCOUNT, draftWith({ totalPaise: 250000 }))
    expect(loadDraft(ACCOUNT)?.totalPaise).toBe(250000)

    const older: Partial<OrderDraft> = { ...emptyDraft(ACCOUNT) }
    delete older.totalPaise
    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(older))
    expect(loadDraft(ACCOUNT)?.totalPaise).toBeNull()
  })
})

describe('a draft restored after the pricing setting changed', () => {
  const rated = (patch: Partial<OrderDraft> = {}) =>
    draftWith({
      items: [
        { ...shirtItem, qty: 2, ratePaise: 80000 },
        { ...otherItem, ratePaise: 120000 },
      ],
      ...patch,
    })

  it('remembers how it was priced, and opens a draft saved before that as item-priced', () => {
    expect(emptyDraft(ACCOUNT).pricing).toBe('item')
    expect(emptyDraft(ACCOUNT, 'total').pricing).toBe('total')

    saveDraft(ACCOUNT, emptyDraft(ACCOUNT, 'total'))
    expect(loadDraft(ACCOUNT)?.pricing).toBe('total')

    const older: Partial<OrderDraft> = { ...emptyDraft(ACCOUNT) }
    delete older.pricing
    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(older))
    expect(loadDraft(ACCOUNT)?.pricing).toBe('item')
  })

  it('leaves a draft alone when the setting is the same', () => {
    const draft = rated()
    expect(matchPricing(draft, 'item')).toEqual({ draft, notice: null })
    const oneTotal = draftWith({ pricing: 'total', totalPaise: 250000 })
    expect(matchPricing(oneTotal, 'total')).toEqual({ draft: oneTotal, notice: null })
  })

  it('adds up the rates of an item-priced draft into the order total, discount included', () => {
    const { draft, notice } = matchPricing(rated({ adjustment: 'discount', adjustmentPaise: 20000 }), 'total')
    // 2 × ₹800 + ₹1,200 − ₹200
    expect(draft).toMatchObject({ pricing: 'total', totalPaise: 260000, adjustmentPaise: null })
    expect(notice).toContain('₹2,600')
    expect(notice).toContain('one total')
  })

  it('adds an extra charge on top', () => {
    expect(matchPricing(rated({ adjustment: 'extra', adjustmentPaise: 5000 }), 'total').draft.totalPaise).toBe(285000)
  })

  it('leaves the total empty (not set yet) when a discount takes everything off', () => {
    const { draft, notice } = matchPricing(rated({ adjustment: 'discount', adjustmentPaise: 999999 }), 'total')
    expect(draft).toMatchObject({ pricing: 'total', totalPaise: null, adjustmentPaise: null })
    expect(notice).toBeNull()
  })

  it('switches an item-priced draft with nothing priced yet without a word', () => {
    const { draft, notice } = matchPricing(draftWith({ items: [{ ...shirtItem, ratePaise: null }] }), 'total')
    expect(draft).toMatchObject({ pricing: 'total', totalPaise: null })
    expect(notice).toBeNull()
  })

  it('keeps an order total that is already there', () => {
    const { draft } = matchPricing(rated({ totalPaise: 300000 }), 'total')
    expect(draft.totalPaise).toBe(300000)
  })

  it('drops the typed total of a one-total draft, says how much it was, and keeps the item rates', () => {
    const { draft, notice } = matchPricing(rated({ pricing: 'total', totalPaise: 250000 }), 'item')
    expect(draft).toMatchObject({ pricing: 'item', totalPaise: null })
    expect(draft.items.map((line) => line.ratePaise)).toEqual([80000, 120000])
    expect(notice).toContain('₹2,500')
    expect(notice).toContain('each item')
  })

  it('switches a one-total draft with no total typed without a word', () => {
    const { draft, notice } = matchPricing(draftWith({ pricing: 'total', items: [shirtItem] }), 'item')
    expect(draft.pricing).toBe('item')
    expect(notice).toBeNull()
  })
})

describe('the tailor of an order', () => {
  const TAILOR = 'f0000000-0000-4000-8000-0000000000a1'
  const build = (patch: Partial<OrderDraft>) =>
    buildOrderInput(draftWith({ items: [shirtItem], deliveryDate: '2026-12-10', ...patch }), {
      garments,
      baselines: {},
      today: '2026-12-03',
      keepHiddenValues: false,
    })

  it('sends no tailor unless one is picked', () => {
    expect(build({})).toMatchObject({ tailorId: null, tailorName: null })
  })

  it('sends a tailor from the list by id, with no typed name', () => {
    expect(build({ tailorId: TAILOR })).toMatchObject({ tailorId: TAILOR, tailorName: null })
  })

  it('sends a one-off name typed under Other, trimmed, and no id', () => {
    expect(build({ tailorOther: '  Visiting Karigar ' })).toMatchObject({ tailorId: null, tailorName: 'Visiting Karigar' })
  })

  it('treats Other with nothing typed as no tailor', () => {
    expect(build({ tailorOther: '   ' })).toMatchObject({ tailorId: null, tailorName: null })
  })

  it('lets Other win when both are somehow set, so a typed name is never lost', () => {
    expect(build({ tailorId: TAILOR, tailorOther: 'Visiting Karigar' })).toMatchObject({ tailorId: null, tailorName: 'Visiting Karigar' })
  })

  it('the schema takes a tailor, and none, and refuses a name over 40 letters', () => {
    expect(orderInputSchema.safeParse({ ...validInput, tailorId: TAILOR }).success).toBe(true)
    const withoutTailor: Partial<OrderInput> = { ...validInput }
    delete withoutTailor.tailorId
    delete withoutTailor.tailorName
    expect(orderInputSchema.safeParse(withoutTailor).success).toBe(true)
    const long = orderInputSchema.safeParse({ ...validInput, tailorName: 'x'.repeat(41) })
    expect(long.success).toBe(false)
    expect(long.error?.issues.map((issue) => issue.message)).toContain('Keep the tailor name under 40 letters')
  })

  it('opens a draft saved before tailors existed, with no tailor', () => {
    localStorage.clear()
    saveDraft(ACCOUNT, draftWith({ items: [shirtItem] }))
    const raw = JSON.parse(localStorage.getItem(draftKey(ACCOUNT)) ?? '{}')
    delete raw.tailorId
    delete raw.tailorOther
    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(raw))
    expect(loadDraft(ACCOUNT)).toMatchObject({ tailorId: null, tailorOther: null })
  })
})
