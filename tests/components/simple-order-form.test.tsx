import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { OrderForm, type OrderFormProps } from '@/components/order-form/order-form'
import type { FieldDef } from '@/lib/measurement-values'
import { emptyDraft, groupKey, loadDraft, saveDraft } from '@/lib/order-draft'

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const actions = vi.hoisted(() => ({ createOrderAction: vi.fn(), updateOrderAction: vi.fn() }))
vi.mock('@/app/(app)/orders/actions', () => actions)

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const RAVI = 'b0000000-0000-4000-8000-000000000001'
const MEERA = 'b0000000-0000-4000-8000-000000000002'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000002'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const SHOULDER = 'd0000000-0000-4000-8000-000000000002'
const LENGTH = 'd0000000-0000-4000-8000-000000000003'
const ORDER = 'f0000000-0000-4000-8000-000000000001'
const ITEM = 'f0000000-0000-4000-8000-000000000002'
const inches = (v: number) => ({ v, loose: false })
const field = (id: string, label: string): FieldDef => ({ id, label, type: 'number', choices: null })

const props: OrderFormProps = {
  mode: 'new',
  flow: 'simple',
  accountId: ACCOUNT,
  people: [{ id: RAVI, name: 'Ravi' }],
  personNames: { [RAVI]: 'Ravi', [MEERA]: 'Meera' },
  garments: [
    { id: SHIRT, name: 'Shirt', fields: [field(CHEST, 'Chest'), field(SHOULDER, 'Shoulder')] },
    { id: KURTA, name: 'Kurta', fields: [field(LENGTH, 'Length')] },
  ],
  baselines: { [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) } },
  initialPersonId: RAVI,
  today: '2027-01-02',
  tailors: [],
}
const family = {
  people: [
    { id: RAVI, name: 'Ravi' },
    { id: MEERA, name: 'Meera' },
  ],
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

const press = (user: UserEvent, name: string) => user.click(screen.getByRole('button', { name }))
const box = (name: string) => screen.getByRole('textbox', { name })
const addOne = (user: UserEvent, garment: string) =>
  user.click(within(screen.getByRole('group', { name: garment })).getByRole('button', { name: 'Increase quantity' }))

it('books a kurta with the shirt measurements in two pages', async () => {
  actions.createOrderAction.mockResolvedValue({ ok: true, data: { orderId: ORDER, slipNo: 1800 } })
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  const steps = within(screen.getByRole('navigation', { name: 'Order steps' })).getAllByRole('listitem')
  expect(steps.map((step) => step.textContent)).toEqual(['1 Measurements', '2 Quantity & payment'])
  expect(box('Chest')).toHaveValue('33.5')
  await user.type(box('Kurta'), '39.5')
  await press(user, 'Next')

  await addOne(user, 'Kurta')
  await press(user, '+7 days')
  await press(user, 'Save order')

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/orders/${ORDER}`))
  expect(actions.createOrderAction).toHaveBeenCalledWith(
    expect.objectContaining({
      items: [expect.objectContaining({ garmentTypeId: KURTA, qty: 1, values: { [LENGTH]: inches(39.5) } })],
      sheet: [
        {
          personId: RAVI,
          garments: [
            { garmentTypeId: SHIRT, values: { [CHEST]: inches(33.5) }, changed: false },
            { garmentTypeId: KURTA, values: { [LENGTH]: inches(39.5) }, changed: true },
          ],
        },
      ],
    }),
  )
})

it('does not save an order with nothing counted, and takes the focus to the reason', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await press(user, 'Next')
  await press(user, '+7 days')
  await press(user, 'Save order')
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one garment')
  expect(screen.getByRole('alert')).toHaveFocus()
  expect(actions.createOrderAction).not.toHaveBeenCalled()
})

it('keeps the quantities, rates and notes when going back to the measurements', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await press(user, 'Next')
  await addOne(user, 'Kurta')
  await user.type(box('Rate (optional)'), '950')
  await user.type(box('Note (optional)'), 'Loose fit')
  await press(user, 'Back to Measurements')
  await user.type(box('Shoulder'), '18')
  await press(user, 'Next')
  expect(box('Rate (optional)')).toHaveValue('950')
  expect(box('Note (optional)')).toHaveValue('Loose fit')
})

it('stops at a number it cannot read, on the sheet of the person it belongs to', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} {...family} />)
  await press(user, 'Meera')
  await user.type(box('Kurta'), '39.3')
  await press(user, 'Ravi')
  await press(user, 'Next')
  expect(screen.getByRole('button', { name: 'Meera' })).toHaveAttribute('aria-pressed', 'true')
  expect(box('Kurta')).toHaveFocus()
  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
})

it('goes to the family member whose Other line has no name yet', async () => {
  const user = userEvent.setup()
  render(<OrderForm {...props} {...family} />)
  await press(user, 'Next')
  await press(user, 'Meera')
  await press(user, 'Other item')
  await press(user, 'Ravi')
  await press(user, '+7 days')
  await press(user, 'Save order')
  expect(screen.getByRole('button', { name: 'Meera' })).toHaveAttribute('aria-pressed', 'true')
  expect(box('Item name')).toHaveFocus()
  expect(screen.getByText('Name the item, e.g. Alteration')).toBeInTheDocument()
})

it('brings back a draft with only measurements typed', () => {
  saveDraft(ACCOUNT, { ...emptyDraft(ACCOUNT, 'item', 'simple'), measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } })
  render(<OrderForm {...props} />)
  expect(screen.getByText('Continuing your unsaved order')).toBeInTheDocument()
  expect(box('Kurta')).toHaveValue('39.5')
})

it('opens a draft typed in the detailed flow on the measurements, with its items kept', async () => {
  const user = userEvent.setup()
  saveDraft(ACCOUNT, {
    ...emptyDraft(ACCOUNT),
    step: 3,
    items: [{ key: 'k1', personId: RAVI, garmentTypeId: KURTA, itemName: 'Kurta', qty: 2, ratePaise: 95000, notes: '' }],
  })
  render(<OrderForm {...props} />)
  expect(box('Chest')).toBeVisible()
  await press(user, 'Next')
  expect(within(screen.getByRole('group', { name: 'Kurta' })).getByRole('textbox', { name: 'Quantity' })).toHaveValue('2')
})

it('keeps a draft with only measurements when the shop goes back to Detailed', async () => {
  const draft = { ...emptyDraft(ACCOUNT, 'item', 'simple'), measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } }
  saveDraft(ACCOUNT, draft)
  const { unmount } = render(<OrderForm {...props} flow="detailed" />)
  await new Promise((resolve) => setTimeout(resolve, 700)) // past the autosave
  unmount()
  expect(loadDraft(ACCOUNT)?.measureTexts).toEqual(draft.measureTexts)
})

it('goes back to someone on screen when the last line of an archived family member is taken off', async () => {
  actions.updateOrderAction.mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup()
  const line = { garmentTypeId: SHIRT, itemName: 'Shirt', qty: 1, ratePaise: null, notes: '' }
  render(
    <OrderForm
      {...props}
      mode="edit"
      onSheet={[RAVI, MEERA]}
      order={{
        orderId: ORDER,
        slipNo: 1800,
        bookingDate: '2027-01-02',
        deliveryDate: '2027-01-09',
        adjustmentPaise: 0,
        fixedTotalPaise: null,
        tailorId: null,
        tailorName: null,
        notes: '',
        paidPaise: 0,
        items: [
          { ...line, id: ITEM, personId: RAVI },
          { ...line, id: 'f0000000-0000-4000-8000-000000000003', personId: MEERA },
        ],
      }}
    />,
  )
  await press(user, 'Next')
  await press(user, 'Meera')
  await user.click(within(screen.getByRole('group', { name: 'Shirt for Meera' })).getByRole('button', { name: 'Decrease quantity' }))
  await addOne(user, 'Kurta')
  await press(user, 'Save changes')
  const [, sent] = actions.updateOrderAction.mock.calls[0]
  expect(sent.items.map((item: { personId: string }) => item.personId)).toEqual([RAVI, RAVI])
})

it('edits an order with everyone on its sheet kept', async () => {
  actions.updateOrderAction.mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup()
  render(
    <OrderForm
      {...props}
      {...family}
      mode="edit"
      onSheet={[RAVI, MEERA]}
      baselines={{ [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) }, [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }}
      order={{
        orderId: ORDER,
        slipNo: 1800,
        bookingDate: '2027-01-02',
        deliveryDate: '2027-01-09',
        adjustmentPaise: 0,
        fixedTotalPaise: null,
        tailorId: null,
        tailorName: null,
        notes: '',
        paidPaise: 0,
        items: [{ id: ITEM, personId: RAVI, garmentTypeId: SHIRT, itemName: 'Shirt', qty: 1, ratePaise: null, notes: '' }],
      }}
    />,
  )
  await press(user, 'Next')
  await press(user, 'Save changes')
  const [, sent] = actions.updateOrderAction.mock.calls[0]
  expect(sent.sheet.map((person: { personId: string }) => person.personId)).toEqual([RAVI, MEERA])
})
