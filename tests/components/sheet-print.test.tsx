import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SheetSection } from '@/app/(app)/orders/[orderId]/sheet-section'
import { SlipView } from '@/app/(app)/orders/[orderId]/slip/slip-view'
import type { SheetPerson } from '@/lib/measurement-sheet'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'
import type { SlipSettings } from '@/server/settings'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/share-slip', () => ({ shareSlip: vi.fn() }))

const field = (id: string, label: string, v: number) => ({ id, label, type: 'number' as const, value: { v, loose: false } })
const shirt = { garmentTypeId: 'shirt', garment: 'Shirt', fields: [field('l', 'Length', 29.5), field('c', 'Chest', 33.5)] }
const kurta = { garmentTypeId: 'kurta', garment: 'Kurta', fields: [field('k', 'Length', 39.5)] }
const ravi: SheetPerson = { personId: 'p1', personName: 'Ravi', garments: [shirt, kurta] }
const meera: SheetPerson = {
  personId: 'p2',
  personName: 'Meera',
  garments: [{ ...shirt, fields: [field('l', 'Length', 25), field('c', 'Chest', 30)] }],
}

const item = (over: Partial<OrderItemDetail> = {}): OrderItemDetail => ({
  id: 'i1',
  personId: 'p1',
  personName: 'Ravi',
  garmentTypeId: 'kurta',
  name: 'Kurta',
  qty: 2,
  ratePaise: 0,
  notes: 'Loose fit',
  deliveredAt: null,
  snapshot: { garment: 'Kurta', fields: kurta.fields },
  ...over,
})
const order = (over: Partial<OrderDetail> = {}): OrderDetail => ({
  orderId: 'o1',
  slipNo: 1800,
  status: 'booked',
  accountId: 'a1',
  mobile: '9825012345',
  bookingDate: '2027-01-02',
  deliveryDate: '2027-01-09',
  adjustmentPaise: 0,
  fixedTotalPaise: null,
  tailorId: null,
  tailorName: null,
  notes: '',
  updatedAt: '2027-01-02T06:30:00Z',
  itemsPaise: 0,
  totalPaise: 0,
  paidPaise: 0,
  balancePaise: 0,
  items: [item()],
  payments: [],
  sheet: [ravi, meera],
  ...over,
})
const shop = (paper: SlipSettings['paper']): SlipSettings => ({
  name: 'Umiya',
  address: '',
  phone: '',
  logo: null,
  printEnabled: true,
  shareEnabled: false,
  paper,
  textSize: 'large',
})

describe.each(['a5', '80mm', '58mm'] as const)('the slip of a Simple order on %s', (paper) => {
  it('prints what is ordered and then the whole sheet once, for the people ordering', async () => {
    const user = userEvent.setup()
    render(<SlipView order={order()} shop={shop(paper)} />)
    await user.click(screen.getByRole('button', { name: 'Measurements' }))
    const sheet = screen.getByRole('region', { name: 'Measurement sheet' })
    expect(sheet).toHaveTextContent('Kurta ×2')
    expect(sheet).toHaveTextContent('Kurta: Loose fit')
    expect(sheet).toHaveTextContent('Chest33.5')
    expect(sheet.textContent?.match(/39\.5/g)).toHaveLength(1)
    // Meera was only measured: nothing of hers is being stitched.
    expect(sheet).not.toHaveTextContent('Chest30')
  })

  it('puts the sheet under the items of the bill when asked', async () => {
    const user = userEvent.setup()
    render(<SlipView order={order()} shop={shop(paper)} />)
    const bill = screen.getByRole('region', { name: 'Slip' })
    expect(bill).not.toHaveTextContent('Chest 33.5')
    await user.click(screen.getByRole('checkbox', { name: 'Include measurements' }))
    expect(bill).toHaveTextContent('Shirt: Length 29.5 · Chest 33.5')
    expect(bill.textContent?.match(/39\.5/g)).toHaveLength(1)
  })

  it('says whose each sheet is when several people order', async () => {
    const user = userEvent.setup()
    const forBoth = order({ items: [item(), item({ id: 'i2', personId: 'p2', personName: 'Meera', garmentTypeId: 'shirt', name: 'Shirt', qty: 1, notes: '' })] })
    render(<SlipView order={forBoth} shop={shop(paper)} />)
    await user.click(screen.getByRole('button', { name: 'Measurements' }))
    const text = screen.getByRole('region', { name: 'Measurement sheet' }).textContent ?? ''
    const order1 = ['RaviKurta ×2', 'Chest33.5', 'MeeraShirt ×1', 'Chest30'].map((part) => text.indexOf(part))
    expect(order1.every((at) => at >= 0)).toBe(true)
    expect(order1).toEqual([...order1].sort((a, b) => a - b))
  })
})

it('offers no measurements when the sheet has none for the people ordering', () => {
  render(<SlipView order={order({ sheet: [{ ...ravi, garments: [] }, meera] })} shop={shop('a5')} />)
  expect(screen.queryByRole('button', { name: 'Measurements' })).not.toBeInTheDocument()
})

it('shows the sheet of everyone measured on the order page', () => {
  render(<SheetSection sheet={[ravi, meera]} />)
  expect(screen.getByRole('group', { name: 'Ravi' })).toHaveTextContent('Chest33.5')
  expect(screen.getByRole('group', { name: 'Ravi' })).toHaveTextContent('Kurta39.5')
  expect(screen.getByRole('group', { name: 'Meera' })).toHaveTextContent('Chest30')
})

it('says so when nothing was measured', () => {
  render(<SheetSection sheet={[]} />)
  expect(screen.getByText('No measurements on this order')).toBeInTheDocument()
})
