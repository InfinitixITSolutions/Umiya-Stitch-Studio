import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { OrderForm, type OrderFormProps } from '@/components/order-form/order-form'
import type { GarmentDef } from '@/lib/measurement-values'
import { draftKey, emptyDraft, groupKey, saveDraft } from '@/lib/order-draft'

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const actions = vi.hoisted(() => ({ createOrderAction: vi.fn(), updateOrderAction: vi.fn() }))
vi.mock('@/app/(app)/orders/actions', () => actions)

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const RAVI = 'b0000000-0000-4000-8000-000000000001'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const PANT = 'c0000000-0000-4000-8000-000000000002'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const SHOULDER = 'd0000000-0000-4000-8000-000000000002'
const WAIST = 'd0000000-0000-4000-8000-000000000003'
const ORDER = 'f0000000-0000-4000-8000-000000000001'
const ITEM = 'f0000000-0000-4000-8000-000000000002'

const garments: GarmentDef[] = [
  {
    id: SHIRT,
    name: 'Shirt',
    fields: [
      { id: CHEST, label: 'Chest', type: 'number', choices: null },
      { id: SHOULDER, label: 'Shoulder', type: 'number', choices: null },
    ],
  },
  { id: PANT, name: 'Pant', fields: [{ id: WAIST, label: 'Waist', type: 'number', choices: null }] },
]

const props: OrderFormProps = {
  mode: 'new',
  accountId: ACCOUNT,
  people: [{ id: RAVI, name: 'Ravi Patel' }],
  personNames: { [RAVI]: 'Ravi Patel' },
  garments,
  baselines: { [groupKey(RAVI, SHIRT)]: { [CHEST]: { v: 33.5, loose: false } } },
  initialPersonId: RAVI,
  today: '2026-12-04',
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

const group = (name: string) => screen.getByRole('group', { name })
const rateOf = (name: string) => within(group(name)).getByRole('textbox', { name: 'Rate (optional)' })

/** One Shirt at ₹800, delivery in 7 days, ₹500 advance: ready to save. */
async function fillShirtOrder(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Shirt' }))
  await user.type(rateOf('Shirt'), '800')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('region', { name: 'Shirt' })).toHaveTextContent('Same as last time ✓')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: '+7 days' }))
  await user.type(screen.getByRole('textbox', { name: 'Advance paid' }), '500')
}

it('keeps everything typed when save fails', async () => {
  actions.createOrderAction.mockResolvedValue({ ok: false, error: 'network' })
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await fillShirtOrder(user)

  await user.click(screen.getByRole('button', { name: 'Save order' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
  expect(router.replace).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Delivery date')).toHaveValue('2026-12-11')
  expect(screen.getByRole('textbox', { name: 'Advance paid' })).toHaveValue('500')
  const stored = JSON.parse(localStorage.getItem(draftKey(ACCOUNT)) ?? 'null')
  expect(stored).toMatchObject({ deliveryDate: '2026-12-11', advancePaise: 50000, items: [{ garmentTypeId: SHIRT, ratePaise: 80000 }] })

  await user.click(screen.getByRole('button', { name: 'Back to Measurements' }))
  await user.click(screen.getByRole('button', { name: 'Back to Items' }))
  expect(rateOf('Shirt')).toHaveValue('800')
})

it('saves once on double tap', async () => {
  actions.createOrderAction.mockReturnValue(new Promise(() => {})) // a slow network: still saving
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await fillShirtOrder(user)

  await user.dblClick(screen.getByRole('button', { name: 'Save order' }))

  expect(actions.createOrderAction).toHaveBeenCalledTimes(1)
  expect(actions.createOrderAction).toHaveBeenCalledWith(
    expect.objectContaining({
      accountId: ACCOUNT,
      bookingDate: '2026-12-04',
      deliveryDate: '2026-12-11',
      advancePaise: 50000,
      advanceMethod: 'cash',
      items: [
        expect.objectContaining({ personId: RAVI, garmentTypeId: SHIRT, qty: 1, ratePaise: 80000, values: { [CHEST]: { v: 33.5, loose: false } } }),
      ],
    }),
  )
})

it('restores a draft after reload', async () => {
  saveDraft(ACCOUNT, {
    ...emptyDraft(ACCOUNT),
    items: [{ key: 'k1', personId: RAVI, garmentTypeId: PANT, itemName: '', qty: 1, ratePaise: 120000, notes: '' }],
  })
  render(<OrderForm {...props} />)

  expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
  expect(rateOf('Pant')).toHaveValue('1200')
})

it('saves, clears the draft and opens the order', async () => {
  actions.createOrderAction.mockResolvedValue({ ok: true, data: { orderId: ORDER, slipNo: 1745 } })
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await fillShirtOrder(user)

  await user.click(screen.getByRole('button', { name: 'Save order' }))

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/orders/${ORDER}`))
  expect(toast.success).toHaveBeenCalledWith('Slip #1745 saved')
  // A pending autosave must not bring the saved order back as a draft.
  await new Promise((resolve) => setTimeout(resolve, 700))
  expect(localStorage.getItem(draftKey(ACCOUNT))).toBeNull()
})

it('asks for a garment, but not for a rate, before moving on', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one garment')

  await user.click(screen.getByRole('button', { name: 'Shirt' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
  // The price is set later, after measuring: an empty rate does not block the next step.
  expect(screen.queryByText('Enter the rate')).not.toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
})

it('tapping a garment again adds one more piece', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)

  await user.click(screen.getByRole('button', { name: 'Shirt' }))
  await user.click(screen.getByRole('button', { name: 'Shirt' }))

  expect(screen.getAllByRole('group', { name: 'Shirt' })).toHaveLength(1)
  expect(within(group('Shirt')).getByRole('textbox', { name: 'Quantity' })).toHaveValue('2')
})

it('says when measurements were changed, and sends the new ones', async () => {
  actions.createOrderAction.mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await user.click(screen.getByRole('button', { name: 'Shirt' }))
  await user.type(rateOf('Shirt'), '800')
  await user.click(screen.getByRole('button', { name: 'Next' }))

  const card = screen.getByRole('region', { name: 'Shirt' })
  await user.click(within(card).getByRole('button', { expanded: false }))
  const chest = within(card).getByRole('textbox', { name: 'Chest' })
  expect(chest).toHaveValue('33½')
  await user.clear(chest)
  await user.type(chest, '34')
  expect(card).toHaveTextContent('Changed')
  expect(card).not.toHaveTextContent('Same as last time')

  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: '+3 days' }))
  await user.click(screen.getByRole('button', { name: 'Save order' }))
  expect(actions.createOrderAction).toHaveBeenCalledWith(
    expect.objectContaining({ items: [expect.objectContaining({ values: { [CHEST]: { v: 34, loose: false } } })] }),
  )
})

it('stops on a measurement that is not in shop notation', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await user.click(screen.getByRole('button', { name: 'Pant' }))
  await user.type(rateOf('Pant'), '1200')
  await user.click(screen.getByRole('button', { name: 'Next' }))

  const waist = within(screen.getByRole('region', { name: 'Pant' })).getByRole('textbox', { name: 'Waist' })
  await user.type(waist, '32.7')
  await user.click(screen.getByRole('button', { name: 'Next' }))

  expect(screen.getByText('Use a whole number with ¼, ½ or ¾')).toBeInTheDocument()
  expect(waist).toHaveFocus()
  expect(screen.queryByRole('textbox', { name: 'Advance paid' })).not.toBeInTheDocument()
})

it('edits an order without the advance, and saves the changes', async () => {
  actions.updateOrderAction.mockResolvedValue({ ok: true, data: null })
  const user = userEvent.setup()
  render(
    <OrderForm
      {...props}
      mode="edit"
      baselines={{ [groupKey(RAVI, PANT)]: { [WAIST]: { v: 32, loose: false } } }}
      order={{
        orderId: ORDER,
        slipNo: 1750,
        bookingDate: '2026-12-01',
        deliveryDate: '2026-12-08',
        adjustmentPaise: 0,
        notes: '',
        paidPaise: 100000,
        items: [{ id: ITEM, personId: RAVI, garmentTypeId: PANT, itemName: 'Pant', qty: 1, ratePaise: 120000, notes: '' }],
      }}
    />,
  )

  expect(screen.queryByText('Continuing your unsaved order')).not.toBeInTheDocument()
  await user.clear(rateOf('Pant'))
  await user.type(rateOf('Pant'), '1300')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('region', { name: 'Pant' })).toHaveTextContent('Same as last time ✓')
  await user.click(screen.getByRole('button', { name: 'Next' }))

  expect(screen.queryByRole('textbox', { name: 'Advance paid' })).not.toBeInTheDocument()
  expect(screen.getByText('Paid so far')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save changes' }))

  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slip #1750 saved'))
  expect(actions.updateOrderAction).toHaveBeenCalledWith(ORDER, {
    accountId: ACCOUNT,
    bookingDate: '2026-12-01',
    deliveryDate: '2026-12-08',
    adjustmentPaise: 0,
    notes: '',
    items: [{ id: ITEM, personId: RAVI, garmentTypeId: PANT, itemName: null, qty: 1, ratePaise: 130000, values: { [WAIST]: { v: 32, loose: false } }, notes: '' }],
  })
  expect(localStorage.getItem(draftKey(ACCOUNT))).toBeNull()
})
