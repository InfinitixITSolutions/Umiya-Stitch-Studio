// @vitest-environment node
import { parseSnapshot, type Snapshot } from '@/lib/measurement-values'
import type { SheetData, SheetItem, SheetOrder, SheetPerson } from '@/server/backup/sheet-data'
import { sheetRows } from '@/server/backup/sheet-rows'

const SHIRT = 'g-shirt'
const PANT = 'g-pant'

/** snapshot('Shirt', { Length: 28.25, Stomach: '38.25+', Collar: 'Chinese' }), the shape saved on an order item. */
function snapshot(garment: string, values: Record<string, number | string>): Snapshot {
  const fields = Object.entries(values).map(([label, value]) => {
    const number = typeof value === 'number' ? { v: value, loose: false } : /^[\d.]+\+$/.test(value) ? { v: parseFloat(value), loose: true } : null
    return { id: `f-${label}`, label, type: number ? 'number' : 'choice', value: number ?? { c: value } }
  })
  return parseSnapshot({ garment, fields })!
}

const person = (over: Partial<SheetPerson> = {}): SheetPerson => ({
  id: 'p-1', name: 'Ramesh Patel', customerNo: 101, removed: false, notes: '', mobile: '9876500001', altMobile: null, current: [], ...over,
})
const item = (over: Partial<SheetItem> = {}): SheetItem => ({
  personId: 'p-1', garmentTypeId: SHIRT, name: 'Shirt', qty: 1, ratePaise: 60000, notes: '', deliveredAt: null, snapshot: null, ...over,
})
const order = (over: Partial<SheetOrder> = {}): SheetOrder => ({
  slipNo: 1752, status: 'booked', mobile: '9876500001', altMobile: null, bookingDate: '2026-12-28', deliveryDate: '2027-01-08',
  adjustmentPaise: 0, fixedTotalPaise: null, tailorName: null, notes: '', totalPaise: 60000, paidPaise: 0, items: [item()], payments: [], ...over,
})
const rows = (over: Partial<SheetData>) => sheetRows({ shopName: 'Umiya Cutpiece', orders: [], people: [person()], ...over })
/** The row of the only order given. */
const rowOf = (over: Partial<SheetOrder>, people: SheetPerson[] = [person()]) => rows({ orders: [order(over)], people })[0]

describe('an order row', () => {
  it('says who, when and what state the order is in', () => {
    expect(rowOf({ status: 'ready', altMobile: '9876500011', tailorName: 'Mahesh' })).toMatchObject({
      slipNo: 1752, status: 'Ready', tone: 'ready', customer: 'Ramesh Patel (#101)', mobile: '9876500001', altMobile: '9876500011',
      bookingDate: '2026-12-28', deliveryDate: '2027-01-08', tailor: 'Mahesh',
    })
  })

  it('names each person once, and says when one was removed', () => {
    const people = [person(), person({ id: 'p-2', name: 'Son', customerNo: 102, removed: true })]
    expect(rowOf({ items: [item(), item({ personId: 'p-2' }), item({ personId: 'p-2' })] }, people).customer).toBe('Ramesh Patel (#101)\nSon (#102, removed)')
  })

  it('lists the payments with date, amount, method and note', () => {
    const payments = [
      { amountPaise: 50000, method: 'cash' as const, paidOn: '2026-12-28', note: 'Advance' },
      { amountPaise: 45050, method: 'upi' as const, paidOn: '2026-12-29', note: '' },
    ]
    expect(rowOf({ payments, paidPaise: 95050 }).payments).toBe('28 Dec 2026: ₹500 Cash (Advance)\n29 Dec 2026: ₹450.50 UPI')
  })

  it('puts the order note, item notes and customer note together, each labelled', () => {
    const row = rowOf({ notes: 'For wedding', items: [item({ notes: 'Double pocket' })] }, [person({ notes: 'Prefers calls' })])
    expect(row.notes).toBe('For wedding\nShirt: Double pocket\nCustomer: Prefers calls')
  })
})

describe('items', () => {
  it('shows the rate and the amount', () => {
    const items = [item({ qty: 2 }), item({ garmentTypeId: PANT, name: 'Pant', ratePaise: 70050 })]
    expect(rowOf({ items }).items).toBe('Shirt × 2 @ ₹600 = ₹1,200\nPant × 1 = ₹700.50')
  })

  it('says whose piece it is when the order is for several people', () => {
    const people = [person({ name: 'Father' }), person({ id: 'p-2', name: 'Son', customerNo: 102 })]
    const row = rowOf({ items: [item({ snapshot: snapshot('Shirt', { Chest: 40 }) }), item({ personId: 'p-2', notes: 'Slim' })] }, people)
    expect(row.items).toBe('Father, Shirt × 1 = ₹600\nSon, Shirt × 1 = ₹600')
    expect(row.measurements[0].label).toBe('Father, Shirt')
    expect(row.notes).toBe('Son, Shirt: Slim')
  })

  it('says which pieces were given, on the shop day, while the order is still open', () => {
    // 20:00 UTC on the 23rd is already the 24th in the shop.
    expect(rowOf({ items: [item({ deliveredAt: '2026-12-23T20:00:00+00:00' }), item()] }).items).toBe('Shirt × 1 = ₹600\n    given 24 Dec 2026\nShirt × 1 = ₹600')
  })

  it.each([
    [-20000, 'Discount −₹200'],
    [75000, 'Extra ₹750'],
  ])('ends with the discount or extra (%i)', (adjustmentPaise, line) => {
    expect(rowOf({ adjustmentPaise }).items).toBe(`Shirt × 1 = ₹600\n${line}`)
  })

  it('prints no price, discount or extra when the order has one total', () => {
    const row = rowOf({ fixedTotalPaise: 120000, totalPaise: 120000, adjustmentPaise: -20000, items: [item({ qty: 2 })] })
    expect(row.items).toBe('Shirt × 2')
    expect(row.totalPaise).toBe(120000)
  })
})

describe('money', () => {
  const money = (over: Partial<SheetOrder>) => {
    const { totalPaise, unpriced, paidPaise, duePaise, refundPaise } = rowOf(over)
    return { totalPaise, unpriced, paidPaise, duePaise, refundPaise }
  }

  it('is due, settled or to refund, each to the paisa', () => {
    expect(money({ totalPaise: 85050, paidPaise: 40000 })).toEqual({ totalPaise: 85050, unpriced: false, paidPaise: 40000, duePaise: 45050, refundPaise: null })
    expect(money({ totalPaise: 85050, paidPaise: 85050 })).toMatchObject({ duePaise: null, refundPaise: null })
    expect(money({ totalPaise: 120000, paidPaise: 140000 })).toMatchObject({ duePaise: null, refundPaise: 20000 })
  })

  it('has no balance while there is no price, even with an advance paid', () => {
    expect(money({ totalPaise: 0, paidPaise: 50000, items: [item({ ratePaise: 0 })] })).toEqual({ totalPaise: 0, unpriced: true, paidPaise: 50000, duePaise: null, refundPaise: null })
    expect(rowOf({ totalPaise: 0, items: [item({ ratePaise: 0 })] }).items).toBe('Shirt × 1, price not set')
  })

  it('leaves the balance of a cancelled order blank, and says what was paid on it', () => {
    const row = rowOf({ status: 'cancelled', paidPaise: 50000, notes: 'Changed plans' })
    expect(row).toMatchObject({ status: 'Cancelled', paidPaise: 50000, duePaise: null, refundPaise: null, notes: 'Changed plans\n₹500 was paid on this cancelled order' })
    expect(rowOf({ status: 'cancelled' }).notes).toBe('')
  })
})

describe('measurements', () => {
  it('keeps quarters, halves, three quarters and loose exactly', () => {
    const shirt = snapshot('Shirt', { Length: 28.25, Shoulder: 18, Sleeve: 24.75, Chest: 40.5, Stomach: '38.25+', Collar: 'Chinese' })
    expect(rowOf({ items: [item({ snapshot: shirt })] }).measurements).toEqual([
      { label: 'Shirt', fields: ['Length 28.25', 'Shoulder 18', 'Sleeve 24.75', 'Chest 40.5', 'Stomach 38.25+', 'Collar Chinese'] },
    ])
  })

  it('leaves out a piece with none', () => {
    expect(rowOf({ items: [item({ snapshot: snapshot('Shirt', {}) }), item({ garmentTypeId: null, name: 'Alteration' })] }).measurements).toEqual([])
  })
})

describe('customer rows', () => {
  const set = (values: Record<string, number | string>, garmentTypeId = SHIRT, garment = 'Shirt') => ({ garmentTypeId, snapshot: snapshot(garment, values) })
  const measured = (slipNo: number, values: Record<string, number | string>, over: Partial<SheetOrder> = {}) =>
    order({ slipNo, items: [item({ snapshot: snapshot('Shirt', values) })], ...over })

  it('has a row for a customer with no order, measured or not', () => {
    const people = [person({ current: [set({ Chest: 40.25 })], notes: 'Tall' }), person({ id: 'p-2', name: 'New', customerNo: 102, removed: true })]
    expect(rows({ people })).toMatchObject([
      { slipNo: null, status: 'No order yet', tone: 'customer', customer: 'Ramesh Patel (#101)', mobile: '9876500001', totalPaise: null, unpriced: false, paidPaise: null, measurements: [{ label: 'Shirt', fields: ['Chest 40.25'] }], notes: 'Customer: Tall' },
      { status: 'No order yet', customer: 'New (#102, removed)', measurements: [] },
    ])
  })

  it('has none for a customer whose newest slip shows their current measurements', () => {
    expect(rows({ orders: [measured(2, { Chest: 41 }), measured(1, { Chest: 40 })], people: [person({ current: [set({ Chest: 41 })] })] })).toHaveLength(2)
  })

  it('shows only the garments measured again since', () => {
    const people = [person({ current: [set({ Chest: 42 }), set({ Waist: 34 }, PANT, 'Pant')] })]
    const orders = [order({ items: [item({ snapshot: snapshot('Shirt', { Chest: 40 }) }), item({ garmentTypeId: PANT, name: 'Pant', snapshot: snapshot('Pant', { Waist: 34 }) })] })]
    expect(rows({ orders, people })[1]).toMatchObject({ slipNo: null, status: 'Latest measurements', measurements: [{ label: 'Shirt', fields: ['Chest 42'] }] })
  })

  it('shows them when an older slip was edited last, though that slip has them', () => {
    const people = [person({ current: [set({ Chest: 43 })] })]
    expect(rows({ orders: [measured(2, { Chest: 41 }), measured(1, { Chest: 43 })], people })[2]).toMatchObject({ status: 'Latest measurements', measurements: [{ label: 'Shirt', fields: ['Chest 43'] }] })
  })

  it('looks past a newer slip on which that garment was not measured', () => {
    const people = [person({ current: [set({ Chest: 41 })] })]
    expect(rows({ orders: [order({ slipNo: 3 }), measured(2, { Chest: 41 })], people })).toHaveLength(2)
  })

  it('takes the later of two pieces of one garment on a slip as the latest', () => {
    const items = [item({ snapshot: snapshot('Shirt', { Chest: 40 }) }), item({ snapshot: snapshot('Shirt', { Chest: 41 }) })]
    expect(rows({ orders: [order({ items })], people: [person({ current: [set({ Chest: 41 })] })] })).toHaveLength(1)
    expect(rows({ orders: [order({ items })], people: [person({ current: [set({ Chest: 40 })] })] })).toHaveLength(2)
  })

  it('does not mind a field that was renamed since', () => {
    const renamed = parseSnapshot({ garment: 'Shirt', fields: [{ id: 'f-Chest', label: 'Chest size', type: 'number', value: { v: 40, loose: false } }] })!
    expect(rows({ orders: [measured(1, { Chest: 40 })], people: [person({ current: [{ garmentTypeId: SHIRT, snapshot: renamed }] })] })).toHaveLength(1)
  })
})
