import { computeTotals, orderInputSchema, type OrderInput, type OrderItemInput } from '@/lib/order-schema'
import { saveDraft, loadDraft, clearDraft } from '@/lib/order-draft'

const item: OrderItemInput = {
  personId: 'p1',
  garmentTypeId: 'g-shirt',
  itemName: null,
  qty: 1,
  ratePaise: 80000,
  values: null,
  notes: '',
}

const validInput: OrderInput = {
  clientRef: '3f2b8c1e-9a4d-4c7b-8e2f-1a2b3c4d5e6f',
  accountId: 'a1',
  bookingDate: '2026-12-03',
  deliveryDate: '2026-12-10',
  adjustmentPaise: 0,
  notes: '',
  items: [item],
  advancePaise: 0,
  advanceMethod: 'cash',
}

/** In-memory stand-in for window.localStorage. */
function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() { return map.size },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  }
}

it('computes totals', () => {
  expect(computeTotals([{ qty: 2, ratePaise: 80000 }, { qty: 1, ratePaise: 120000 }], -10000, 100000))
    .toEqual({ itemsPaise: 280000, totalPaise: 270000, balancePaise: 170000 })
})

it('accepts a valid order', () => {
  expect(orderInputSchema.safeParse(validInput).success).toBe(true)
})

it.each([
  [{ items: [] }, 'Add at least one garment'],
  [{ deliveryDate: '2026-12-01', bookingDate: '2026-12-03' }, "Delivery date can't be before booking date"],
  [{ items: [{ ...item, qty: 0 }] }, 'Quantity must be at least 1'],
  [{ items: [{ ...item, garmentTypeId: null, itemName: '' }] }, 'Name the item, e.g. Alteration'],
])('schema rejects %o', (patch, message) => {
  const result = orderInputSchema.safeParse({ ...validInput, ...patch })
  expect(result.success).toBe(false)
  expect(result.error!.issues.map((i) => i.message)).toContain(message)
})

it('draft round-trips and clears', () => {
  const storage = memoryStorage()
  saveDraft('a1', validInput, storage)
  expect(storage.getItem('umiya:order-draft:a1:v1')).not.toBeNull()
  expect(loadDraft('a1', storage)).toEqual(validInput)
  clearDraft('a1', storage)
  expect(loadDraft('a1', storage)).toBeNull()
})

it('ignores a corrupt draft', () => {
  const storage = memoryStorage()
  storage.setItem('umiya:order-draft:a1:v1', '{not json')
  expect(loadDraft('a1', storage)).toBeNull()
})
