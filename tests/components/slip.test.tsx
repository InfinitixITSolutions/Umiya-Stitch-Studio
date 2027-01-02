import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SlipView } from '@/app/(app)/orders/[orderId]/slip/slip-view'
import type { OrderDetail, OrderItemDetail } from '@/server/orders'
import type { SlipSettings } from '@/server/settings'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const shareSlip = vi.hoisted(() => vi.fn())
vi.mock('@/lib/share-slip', () => ({ shareSlip }))

beforeEach(() => vi.clearAllMocks())

const shop: SlipSettings = {
  name: 'Umiya Cutpiece',
  address: 'Gundawadi Main Road, Rajkot',
  logo: null,
  phone: '98898 34334',
  printEnabled: true,
  shareEnabled: true,
  paper: 'a5',
  textSize: 'large',
}

function item(over: Partial<OrderItemDetail> = {}): OrderItemDetail {
  return {
    id: 'i1',
    personId: 'p1',
    personName: 'Ravi Patel',
    garmentTypeId: 'g1',
    name: 'Shirt',
    qty: 2,
    ratePaise: 80000,
    notes: '',
    deliveredAt: null,
    snapshot: null,
    ...over,
  }
}

function order(over: Partial<OrderDetail> = {}): OrderDetail {
  return {
    orderId: 'o1',
    slipNo: 1745,
    status: 'booked',
    accountId: 'a1',
    mobile: '9825012345',
    bookingDate: '2026-12-03',
    deliveryDate: '2026-12-10',
    adjustmentPaise: 0,
    fixedTotalPaise: null,
    tailorId: null,
    tailorName: null,
    notes: '',
    updatedAt: '2026-12-03T06:30:00Z',
    itemsPaise: 280000,
    totalPaise: 280000,
    paidPaise: 100000,
    balancePaise: 180000,
    items: [item(), item({ id: 'i2', name: 'Pant', qty: 1, ratePaise: 120000 })],
    payments: [],
    sheet: null,
    ...over,
  }
}

const slip = () => screen.getByRole('region', { name: 'Slip' })

it('shows the logo above the shop name only when there is one', () => {
  const { rerender } = render(<SlipView order={order()} shop={shop} />)
  expect(document.querySelector('section[aria-label="Slip"] img')).toBeNull()

  rerender(<SlipView order={order()} shop={{ ...shop, logo: 'data:image/png;base64,AAAA' }} />)
  expect(document.querySelector('section[aria-label="Slip"] img')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
})

it('shows the slip as on paper: shop, slip number, dates, items and what is left to pay', () => {
  render(<SlipView order={order()} shop={shop} />)

  expect(slip()).toHaveTextContent('Umiya Cutpiece')
  expect(slip()).toHaveTextContent('Gundawadi Main Road, Rajkot')
  expect(slip()).toHaveTextContent('Slip #1745')
  expect(slip()).toHaveTextContent('Booked Thu, 3 Dec 2026')
  expect(slip()).toHaveTextContent('Delivery Thu, 10 Dec 2026')
  expect(slip()).toHaveTextContent('98250 12345')
  const rows = within(slip()).getAllByRole('row')
  expect(rows[1]).toHaveTextContent(/Shirt\s*2\s*₹800\s*₹1,600/)
  expect(rows[2]).toHaveTextContent(/Pant\s*1\s*₹1,200\s*₹1,200/)
  expect(slip()).toHaveTextContent('Total₹2,800')
  expect(slip()).toHaveTextContent('Paid₹1,000')
  expect(slip()).toHaveTextContent('Remaining₹1,800')
})

it('shows a discount, a refund due, and whose each piece is when it is for several people', () => {
  render(
    <SlipView
      order={order({
        adjustmentPaise: -10000,
        totalPaise: 270000,
        paidPaise: 300000,
        balancePaise: -30000,
        items: [item(), item({ id: 'i2', personId: 'p2', personName: 'Meera Patel', name: 'Kurta', qty: 1 })],
      })}
      shop={shop}
    />,
  )

  expect(slip()).toHaveTextContent('Ravi Patel, Meera Patel')
  expect(within(slip()).getAllByRole('row')[2]).toHaveTextContent('Meera Patel')
  expect(slip()).toHaveTextContent('Items₹2,800')
  expect(slip()).toHaveTextContent('Discount−₹100')
  expect(slip()).toHaveTextContent('Refund due₹300')
})

it('shows only the buttons switched on in Settings', () => {
  const { rerender } = render(<SlipView order={order()} shop={{ ...shop, shareEnabled: false }} />)
  expect(screen.getByRole('button', { name: 'Print' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()

  rerender(<SlipView order={order()} shop={{ ...shop, printEnabled: false }} />)
  expect(screen.queryByRole('button', { name: 'Print' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
})

it('adds the measurements only when asked', async () => {
  const snapshot = {
    garment: 'Shirt',
    fields: [
      { id: 'f1', label: 'Length', type: 'number' as const, value: { v: 28, loose: false } },
      { id: 'f2', label: 'Chest', type: 'number' as const, value: { v: 38.5, loose: true } },
    ],
  }
  const user = userEvent.setup()
  render(<SlipView order={order({ items: [item({ snapshot })] })} shop={shop} />)
  expect(slip()).not.toHaveTextContent('Length 28')

  await user.click(screen.getByRole('checkbox', { name: 'Include measurements' }))

  expect(slip()).toHaveTextContent('Length 28 · Chest 38.5+')
})

it('offers no measurements when the order has none', () => {
  render(<SlipView order={order()} shop={shop} />)
  expect(screen.queryByRole('checkbox', { name: 'Include measurements' })).not.toBeInTheDocument()
})

it('prints with the phone print dialog', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const user = userEvent.setup()
  render(<SlipView order={order()} shop={shop} />)

  await user.click(screen.getByRole('button', { name: 'Print' }))

  expect(print).toHaveBeenCalled()
  print.mockRestore()
})

it('shares the slip picture, and says nothing when the share sheet is closed', async () => {
  shareSlip.mockRejectedValueOnce(new DOMException('Share canceled', 'AbortError'))
  const user = userEvent.setup()
  render(<SlipView order={order()} shop={shop} />)

  await user.click(screen.getByRole('button', { name: 'Share' }))

  await waitFor(() => expect(shareSlip).toHaveBeenCalledWith(slip(), 1745))
  expect(toast.error).not.toHaveBeenCalled()
})

it('says when the picture was downloaded instead', async () => {
  shareSlip.mockResolvedValueOnce('downloaded')
  const user = userEvent.setup()
  render(<SlipView order={order()} shop={shop} />)

  await user.click(screen.getByRole('button', { name: 'Share' }))

  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slip #1745 saved as a picture'))
})

it('says when sharing failed', async () => {
  shareSlip.mockRejectedValueOnce(new Error('canvas failed'))
  const user = userEvent.setup()
  render(<SlipView order={order()} shop={shop} />)

  await user.click(screen.getByRole('button', { name: 'Share' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not share the slip. Try again.'))
})

it('has a separate measurement sheet to print, only when there are measurements', async () => {
  const snapshot = {
    garment: 'Shirt',
    fields: [
      { id: 'f1', label: 'Length', type: 'number' as const, value: { v: 28, loose: false } },
      { id: 'f2', label: 'Chest', type: 'number' as const, value: { v: 38.5, loose: true } },
    ],
  }
  const user = userEvent.setup()
  const { unmount } = render(<SlipView order={order({ items: [item({ snapshot }), item({ id: 'i2', name: 'Pant' })] })} shop={shop} />)

  await user.click(screen.getByRole('button', { name: 'Measurements' }))

  const sheet = screen.getByRole('region', { name: 'Measurement sheet' })
  expect(sheet).toHaveTextContent('Slip #1745')
  // The same shop heading as the bill: name, address and phone.
  expect(sheet).toHaveTextContent('Gundawadi Main Road, Rajkot')
  expect(sheet).toHaveTextContent('98898 34334')
  expect(within(sheet).getByText('Length')).toBeInTheDocument()
  expect(within(sheet).getByText('38.5+')).toBeInTheDocument()
  // Pant has no measurements, so it has no block; no prices are on this sheet.
  expect(sheet).not.toHaveTextContent('Pant')
  expect(sheet).not.toHaveTextContent('₹')
  // The karigar's sheet carries no delivery date (the bill does).
  expect(sheet).not.toHaveTextContent('Delivery')
  expect(screen.queryByRole('region', { name: 'Slip' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Print' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Bill' }))
  expect(screen.getByRole('region', { name: 'Slip' })).toBeInTheDocument()
  unmount()

  render(<SlipView order={order()} shop={shop} />)
  expect(screen.queryByRole('button', { name: 'Measurements' })).not.toBeInTheDocument()
})

it('never shows the tailor, on the bill or on the measurement sheet', async () => {
  const snapshot = { garment: 'Shirt', fields: [{ id: 'f1', label: 'Length', type: 'number' as const, value: { v: 28, loose: false } }] }
  const user = userEvent.setup()
  render(<SlipView order={order({ tailorId: 'e0000000-0000-4000-8000-0000000000a1', tailorName: 'Rafiq Tailor', items: [item({ snapshot })] })} shop={shop} />)

  expect(screen.getByRole('region', { name: 'Slip' })).not.toHaveTextContent(/Rafiq|Tailor/)
  await user.click(screen.getByRole('button', { name: 'Measurements' }))
  expect(screen.getByRole('region', { name: 'Measurement sheet' })).not.toHaveTextContent(/Rafiq|Tailor/)
})

it('shows only the total, without rates or amounts, when the order has one total', () => {
  render(
    <SlipView
      order={order({
        fixedTotalPaise: 250000,
        itemsPaise: 0,
        totalPaise: 250000,
        balancePaise: 150000,
        items: [item({ ratePaise: 0 }), item({ id: 'i2', name: 'Pant', qty: 1, ratePaise: 0 })],
      })}
      shop={shop}
    />,
  )

  expect(screen.queryByRole('columnheader', { name: 'Rate' })).not.toBeInTheDocument()
  expect(screen.queryByRole('columnheader', { name: 'Amount' })).not.toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'Qty' })).toBeInTheDocument()
  expect(slip()).toHaveTextContent('Shirt')
  expect(slip()).toHaveTextContent('Total₹2,500')
  expect(slip()).toHaveTextContent('Paid₹1,000')
  expect(slip()).toHaveTextContent('Remaining₹1,500')
})

describe('on a thermal roll', () => {
  const roll: SlipSettings = { ...shop, paper: '80mm' }
  const pageStyle = () => [...document.querySelectorAll('style')].map((style) => style.textContent).join('')
  const snapshot = {
    garment: 'Shirt',
    fields: [
      { id: 'f1', label: 'Length', type: 'number' as const, value: { v: 28, loose: false } },
      { id: 'f2', label: 'Chest', type: 'number' as const, value: { v: 40.25, loose: true } },
      { id: 'f3', label: 'Collar', type: 'choice' as const, value: { c: 'Mandarin collar' } },
    ],
  }
  async function openSheet(over: Partial<OrderDetail> = {}, settings = roll) {
    const user = userEvent.setup()
    render(<SlipView order={order({ items: [item({ snapshot })], ...over })} shop={settings} />)
    await user.click(screen.getByRole('button', { name: 'Measurements' }))
    return screen.getByRole('region', { name: 'Measurement sheet' })
  }

  it('makes the page the roll, and leaves A5 alone', () => {
    const { unmount } = render(<SlipView order={order()} shop={roll} />)
    expect(pageStyle()).toMatch(/size: 80mm \d+mm/)
    unmount()

    render(<SlipView order={order()} shop={shop} />)
    expect(pageStyle()).toBe('@page { size: A5; margin: 8mm; }')
  })

  it('prints measurements large, two in a row, with a long one on a row of its own', async () => {
    const sheet = await openSheet()

    expect(within(sheet).getByText('40.25+')).toHaveStyle({ fontSize: '22pt' })
    expect(within(sheet).getByText('Chest')).toHaveStyle({ fontSize: '12pt' })
    expect(within(sheet).getByText('40.25+').closest('dl')).toHaveClass('grid-cols-2')
    expect(within(sheet).getByText('40.25+').parentElement).not.toHaveClass('col-span-full')
    expect(within(sheet).getByText('Mandarin collar').parentElement).toHaveClass('col-span-full')
  })

  it('prints one measurement in a row where two do not fit', async () => {
    const sheet = await openSheet({}, { ...roll, paper: '58mm' })
    expect(within(sheet).getByText('40.25+').closest('dl')).toHaveClass('grid-cols-1')
  })

  it('keeps a value on the right when it drops under its label, on the sheet and on the bill', async () => {
    const sheet = await openSheet({}, { ...roll, paper: '58mm' })
    expect(within(sheet).getByText('40.25+')).toHaveClass('ml-auto', 'text-right')
    await userEvent.click(screen.getByRole('button', { name: 'Bill' }))
    expect(within(slip()).getByText('₹1,600')).toHaveClass('ml-auto')
    expect(within(slip()).getByText('₹2,800')).toHaveClass('ml-auto')
  })

  it('draws one line between the last piece and the notes', async () => {
    const sheet = await openSheet({ notes: 'Trial on Friday' })
    expect(within(sheet).getByText(/Trial on Friday/)).not.toHaveClass('border-t')
  })

  it('follows the text size of the shop', async () => {
    const sheet = await openSheet({}, { ...roll, textSize: 'xlarge' })
    expect(within(sheet).getByText('40.25+')).toHaveStyle({ fontSize: '28pt' })
  })

  it('names the person on each piece when there are several', async () => {
    const sheet = await openSheet({
      items: [item({ snapshot }), item({ id: 'i2', personId: 'p2', personName: 'Meera Patel', name: 'Kurta', qty: 1, snapshot })],
    })
    expect(sheet).toHaveTextContent('Shirt ×2 · Ravi Patel')
    expect(sheet).toHaveTextContent('Kurta · Meera Patel')
  })

  it('prints nothing in grey: a thermal head has only black', async () => {
    const sheet = await openSheet()
    expect(sheet.outerHTML).not.toMatch(/black\/|muted|gray|opacity/)
    await userEvent.click(screen.getByRole('button', { name: 'Bill' }))
    expect(slip().outerHTML).not.toMatch(/black\/|muted|gray|opacity/)
  })

  it('says on the bill what the A5 bill says', () => {
    render(
      <SlipView
        order={order({
          adjustmentPaise: -10000,
          totalPaise: 270000,
          paidPaise: 300000,
          balancePaise: -30000,
          notes: 'Urgent',
          items: [item({ notes: 'Slim fit' }), item({ id: 'i2', personId: 'p2', personName: 'Meera Patel', name: 'Kurta', qty: 1 })],
        })}
        shop={roll}
      />,
    )

    expect(slip()).toHaveTextContent('Slip #1745')
    expect(slip()).toHaveTextContent('Booked Thu, 3 Dec 2026')
    expect(slip()).toHaveTextContent('Delivery Thu, 10 Dec 2026')
    expect(slip()).toHaveTextContent('98250 12345')
    expect(slip()).toHaveTextContent(/Shirt\s*Ravi Patel · Slim fit\s*2 × ₹800\s*₹1,600/)
    expect(slip()).toHaveTextContent(/Kurta\s*Meera Patel\s*1 × ₹800\s*₹800/)
    expect(slip()).toHaveTextContent('Items₹2,800')
    expect(slip()).toHaveTextContent('Discount−₹100')
    expect(slip()).toHaveTextContent('Total₹2,700')
    expect(slip()).toHaveTextContent('Refund due₹300')
    expect(slip()).toHaveTextContent('Notes: Urgent')
  })

  it('shows only the quantity of a piece without a rate, and says when the total is not set', () => {
    render(
      <SlipView
        order={order({ itemsPaise: 0, totalPaise: 0, paidPaise: 0, balancePaise: 0, items: [item({ ratePaise: 0 })] })}
        shop={roll}
      />,
    )
    expect(slip()).toHaveTextContent('Qty 2')
    expect(slip()).toHaveTextContent('TotalTo be confirmed')
    expect(slip()).not.toHaveTextContent('Paid in full')
  })

  it('adds the measurements to the bill when asked', async () => {
    const user = userEvent.setup()
    render(<SlipView order={order({ items: [item({ snapshot })] })} shop={roll} />)
    await user.click(screen.getByRole('checkbox', { name: 'Include measurements' }))
    expect(slip()).toHaveTextContent('Length 28 · Chest 40.25+ · Collar Mandarin collar')
  })
})
