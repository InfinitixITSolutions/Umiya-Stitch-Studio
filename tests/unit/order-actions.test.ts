import { createOrderAction, updateOrderAction } from '@/app/(app)/orders/actions'
import type { OrderInput } from '@/lib/order-schema'
import type { DB } from '@/server/db'
import { getOrder } from '@/server/orders'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/server/db', () => ({ getDb: async () => ({ rpc }), getUserId: async () => 'u1' }))

const ORDER = 'f0000000-0000-4000-8000-000000000001'
const PERSON = 'b0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000001'
const LENGTH = 'd0000000-0000-4000-8000-000000000001'
const values = { [LENGTH]: { v: 39.5, loose: false } }

const input: OrderInput = {
  clientRef: 'e0000000-0000-4000-8000-000000000001',
  accountId: 'a0000000-0000-4000-8000-000000000001',
  bookingDate: '2027-01-02',
  deliveryDate: '2027-01-09',
  adjustmentPaise: 0,
  fixedTotalPaise: null,
  tailorId: null,
  tailorName: null,
  notes: '',
  items: [{ personId: PERSON, garmentTypeId: KURTA, itemName: null, qty: 1, ratePaise: 0, values, notes: '' }],
  advancePaise: 0,
  advanceMethod: 'cash',
}
const sheet = [{ personId: PERSON, garments: [{ garmentTypeId: KURTA, values, changed: false }] }]
const sent = [{ person_id: PERSON, garments: [{ garment_type_id: KURTA, values, changed: false }] }]

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [{ order_id: ORDER, slip_no: 1800 }], error: null })
})

it('sends the sheet of a Simple order, and none for a Detailed one', async () => {
  await createOrderAction({ ...input, sheet })
  expect(rpc).toHaveBeenLastCalledWith('create_order', expect.objectContaining({ p_sheet: sent }))
  await createOrderAction(input)
  expect(rpc).toHaveBeenLastCalledWith('create_order', expect.objectContaining({ p_sheet: null }))
  await updateOrderAction(ORDER, { ...input, sheet })
  expect(rpc).toHaveBeenLastCalledWith('update_order', expect.objectContaining({ p_sheet: sent }))
  await updateOrderAction(ORDER, input)
  expect(rpc).toHaveBeenLastCalledWith('update_order', expect.objectContaining({ p_sheet: null }))
})

it('loads the sheet with the names of the people on it', async () => {
  const fields = [{ id: LENGTH, label: 'Length', type: 'number', value: { v: 39.5, loose: false } }]
  const row = (measurement_sheet: unknown) => ({
    id: ORDER,
    slip_no: 1800,
    status: 'booked',
    measurement_sheet,
    sheet_names: { [PERSON]: 'Ravi' },
  })
  const dbWith = (saved: unknown) =>
    ({ query: vi.fn(async (sql: string) => (sql.includes('from public.orders o') ? [row(saved)] : [])) }) as unknown as DB

  const simple = await getOrder(dbWith([{ person_id: PERSON, garments: [{ garment_type_id: KURTA, garment: 'Kurta', fields }] }]), ORDER)
  expect(simple?.sheet).toEqual([{ personId: PERSON, personName: 'Ravi', garments: [{ garmentTypeId: KURTA, garment: 'Kurta', fields }] }])
  expect((await getOrder(dbWith(null), ORDER))?.sheet).toBeNull()
})
