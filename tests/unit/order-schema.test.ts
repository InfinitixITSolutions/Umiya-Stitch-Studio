import type { GarmentDef } from '@/lib/measurement-values'
import {
  buildOrderInput,
  cardChanged,
  clearDraft,
  draftKey,
  emptyDraft,
  groupKey,
  itemsStepErrors,
  loadDraft,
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
  it('asks for a garment, rates and names before measurements', () => {
    expect(itemsStepErrors(draftWith({}))).toEqual({ items: 'Add at least one garment' })
    expect(itemsStepErrors(draftWith({ items: [{ ...shirtItem, ratePaise: null }, { ...otherItem, itemName: '  ' }] }))).toEqual({
      'items.0.ratePaise': 'Enter the rate',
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
