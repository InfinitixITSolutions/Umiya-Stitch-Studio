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
const RAFIQ = 'e0000000-0000-4000-8000-0000000000a1'
const SALIM = 'e0000000-0000-4000-8000-0000000000a2'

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
  tailors: [
    { id: RAFIQ, name: 'Rafiq' },
    { id: SALIM, name: 'Salim' },
  ],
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

it('lets every garment, and an Other line, carry a note', async () => {
  actions.createOrderAction.mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup()
  render(<OrderForm {...props} />)
  await user.click(screen.getByRole('button', { name: 'Shirt' }))
  await user.click(screen.getByRole('button', { name: 'Other' }))
  await user.type(screen.getByRole('textbox', { name: 'Item name' }), 'Alteration')

  const notes = screen.getAllByRole('textbox', { name: 'Note (optional)' })
  expect(notes).toHaveLength(2)
  await user.type(notes[0], 'Collar tight')
  await user.type(notes[1], 'Take in the waist')

  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: '+3 days' }))
  await user.click(screen.getByRole('button', { name: 'Save order' }))
  expect(actions.createOrderAction).toHaveBeenCalledWith(
    expect.objectContaining({
      items: [
        expect.objectContaining({ garmentTypeId: SHIRT, notes: 'Collar tight' }),
        expect.objectContaining({ garmentTypeId: null, itemName: 'Alteration', notes: 'Take in the waist' }),
      ],
    }),
  )
})

it('shows the note of a garment when its order is edited', () => {
  render(
    <OrderForm
      {...props}
      mode="edit"
      order={{
        orderId: ORDER,
        slipNo: 1750,
        bookingDate: '2026-12-01',
        deliveryDate: '2026-12-08',
        adjustmentPaise: 0,
        fixedTotalPaise: null,
        tailorId: null,
        tailorName: null,
        notes: '',
        paidPaise: 0,
        items: [{ id: ITEM, personId: RAVI, garmentTypeId: PANT, itemName: 'Pant', qty: 1, ratePaise: 120000, notes: 'Waist loose' }],
      }}
    />,
  )
  expect(within(group('Pant')).getByRole('textbox', { name: 'Note (optional)' })).toHaveValue('Waist loose')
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
  expect(chest).toHaveValue('33.5')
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

  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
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
        fixedTotalPaise: null,
        tailorId: null,
        tailorName: null,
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
    fixedTotalPaise: null,
    tailorId: null,
    tailorName: null,
    notes: '',
    items: [{ id: ITEM, personId: RAVI, garmentTypeId: PANT, itemName: null, qty: 1, ratePaise: 130000, values: { [WAIST]: { v: 32, loose: false } }, notes: '' }],
  })
  expect(localStorage.getItem(draftKey(ACCOUNT))).toBeNull()
})

describe('one total for the whole order', () => {
  const totalProps: OrderFormProps = { ...props, pricing: 'total' }

  /** One Shirt, delivery in 7 days, then the order total and advance typed on the last step. */
  async function fillTotalOrder(user: UserEvent, total: string) {
    await user.click(screen.getByRole('button', { name: 'Shirt' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: '+7 days' }))
    await user.type(screen.getByRole('textbox', { name: 'Order total' }), total)
  }

  it('has no rate on the items, and one Order total on the last step', async () => {
    const user = userEvent.setup()
    render(<OrderForm {...totalProps} />)
    await user.click(screen.getByRole('button', { name: 'Shirt' }))
    expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('textbox', { name: 'Order total' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Advance paid' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Discount amount|Extra amount/ })).not.toBeInTheDocument()
  })

  it('shows what is left to pay from the typed total and advance', async () => {
    const user = userEvent.setup()
    render(<OrderForm {...totalProps} />)
    await fillTotalOrder(user, '2500')
    await user.type(screen.getByRole('textbox', { name: 'Advance paid' }), '1000')

    expect(screen.getByRole('status', { name: 'Order total' })).toHaveTextContent('₹2,500')
    const summary = screen.getByRole('region', { name: 'Summary' })
    expect(summary).toHaveTextContent('Remaining₹1,500')
  })

  it('saves the typed amount as the order total, with no item rates', async () => {
    actions.createOrderAction.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<OrderForm {...totalProps} />)
    await fillTotalOrder(user, '2500')

    await user.click(screen.getByRole('button', { name: 'Save order' }))

    expect(actions.createOrderAction).toHaveBeenCalledWith(
      expect.objectContaining({
        fixedTotalPaise: 250000,
        adjustmentPaise: 0,
        items: [expect.objectContaining({ garmentTypeId: SHIRT, ratePaise: 0 })],
      }),
    )
  })

  it('keeps a priced order priced item by item, whatever the shop setting', async () => {
    actions.createOrderAction.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<OrderForm {...props} />)
    await fillShirtOrder(user)

    await user.click(screen.getByRole('button', { name: 'Save order' }))

    expect(actions.createOrderAction).toHaveBeenCalledWith(expect.objectContaining({ fixedTotalPaise: null }))
  })

  it('edits a one-total order by its total', async () => {
    actions.updateOrderAction.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(
      <OrderForm
        {...props}
        mode="edit"
        pricing="total"
        order={{
          orderId: ORDER,
          slipNo: 1745,
          bookingDate: '2026-12-03',
          deliveryDate: '2026-12-10',
          adjustmentPaise: 0,
          fixedTotalPaise: 250000,
          tailorId: null,
          tailorName: null,
          notes: '',
          paidPaise: 100000,
          items: [{ id: ITEM, personId: RAVI, garmentTypeId: SHIRT, itemName: 'Shirt', qty: 1, ratePaise: null, notes: '' }],
        }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    const total = screen.getByRole('textbox', { name: 'Order total' })
    expect(total).toHaveValue('2500')
    expect(screen.queryByRole('textbox', { name: 'Advance paid' })).not.toBeInTheDocument()

    await user.clear(total)
    await user.type(total, '2800')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(actions.updateOrderAction).toHaveBeenCalledWith(ORDER, expect.objectContaining({ fixedTotalPaise: 280000 }))
  })
})

describe('a draft typed under the other pricing setting', () => {
  const pant = { key: 'k1', personId: RAVI, garmentTypeId: PANT, itemName: '', qty: 2, ratePaise: 120000, notes: '' }

  it('turns the typed rates into the order total, and says so', async () => {
    saveDraft(ACCOUNT, { ...emptyDraft(ACCOUNT), items: [pant], adjustment: 'discount', adjustmentPaise: 20000 })
    const user = userEvent.setup()
    render(<OrderForm {...props} pricing="total" />)

    expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
    // 2 × ₹1,200 − ₹200: nothing typed is lost, and the person is told where it went.
    expect(screen.getByText(/one total per order[\s\S]*₹2,200/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('textbox', { name: 'Order total' })).toHaveValue('2200')
  })

  it('drops a typed order total when items are priced one by one, and says how much it was', async () => {
    saveDraft(ACCOUNT, { ...emptyDraft(ACCOUNT, 'total'), items: [{ ...pant, ratePaise: null }], totalPaise: 250000 })
    render(<OrderForm {...props} />)

    expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
    expect(screen.getByText(/each item[\s\S]*₹2,500/)).toBeInTheDocument()
    expect(rateOf('Pant')).toHaveValue('')
  })

  it('says nothing extra when the draft already matches the setting', async () => {
    saveDraft(ACCOUNT, { ...emptyDraft(ACCOUNT), items: [pant] })
    render(<OrderForm {...props} />)

    expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
    expect(screen.queryByText(/one total per order|prices each item/)).not.toBeInTheDocument()
  })

  it('saves a draft started under one total as one-total, even after a reload', async () => {
    actions.createOrderAction.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    const { unmount } = render(<OrderForm {...props} pricing="total" />)
    await user.click(screen.getByRole('button', { name: 'Shirt' }))
    // The autosave waits half a second after the last change.
    await waitFor(() => expect(JSON.parse(localStorage.getItem(draftKey(ACCOUNT)) ?? 'null')).toMatchObject({ pricing: 'total' }))
    unmount()

    render(<OrderForm {...props} pricing="total" />)
    expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
    expect(screen.queryByText(/one total per order|prices each item/)).not.toBeInTheDocument()
  })
})

describe('the tailor of an order', () => {
  const tailorGroup = () => screen.getByRole('group', { name: 'Tailor (optional)' })
  const chip = (name: string) => within(tailorGroup()).getByRole('button', { name })
  const lastCall = () => actions.createOrderAction.mock.calls.at(-1)?.[0]

  async function reachLastStep(user: UserEvent, render_: () => void = () => render(<OrderForm {...props} />)) {
    actions.createOrderAction.mockReturnValue(new Promise(() => {}))
    render_()
    await fillShirtOrder(user)
  }

  it('offers the shop\'s tailors as chips on the last step, none picked, and saves without one', async () => {
    const user = userEvent.setup()
    await reachLastStep(user)

    expect(chip('Rafiq')).toHaveAttribute('aria-pressed', 'false')
    expect(chip('Salim')).toHaveAttribute('aria-pressed', 'false')
    expect(chip('Other')).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'Save order' }))
    expect(lastCall()).toMatchObject({ tailorId: null, tailorName: null })
  })

  it('sends the tailor that was picked, and lets a second tap take it back', async () => {
    const user = userEvent.setup()
    await reachLastStep(user)

    await user.click(chip('Salim'))
    expect(chip('Salim')).toHaveAttribute('aria-pressed', 'true')
    await user.click(chip('Rafiq'))
    expect(chip('Salim')).toHaveAttribute('aria-pressed', 'false')
    expect(chip('Rafiq')).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Save order' }))
    expect(lastCall()).toMatchObject({ tailorId: RAFIQ, tailorName: null })

    await user.click(chip('Rafiq'))
    expect(chip('Rafiq')).toHaveAttribute('aria-pressed', 'false')
  })

  it('takes a one-off name under Other, and does not keep it in the list', async () => {
    const user = userEvent.setup()
    await reachLastStep(user)

    expect(screen.queryByRole('textbox', { name: 'Tailor name' })).not.toBeInTheDocument()
    await user.click(chip('Rafiq'))
    await user.click(chip('Other'))
    expect(chip('Rafiq')).toHaveAttribute('aria-pressed', 'false')
    await user.type(screen.getByRole('textbox', { name: 'Tailor name' }), 'Visiting Karigar')
    await user.click(screen.getByRole('button', { name: 'Save order' }))

    expect(lastCall()).toMatchObject({ tailorId: null, tailorName: 'Visiting Karigar' })
    // The list on the screen is still the shop's list.
    expect(within(tailorGroup()).getAllByRole('button').map((button) => button.textContent)).toEqual(['Rafiq', 'Salim', 'Other'])
  })

  it('keeps the tailor in the unsaved draft', async () => {
    const user = userEvent.setup()
    await reachLastStep(user)
    await user.click(chip('Salim'))

    await waitFor(() => expect(JSON.parse(localStorage.getItem(draftKey(ACCOUNT)) ?? 'null')).toMatchObject({ tailorId: SALIM, tailorOther: null }))
  })

  it('drops a draft\'s tailor who has since been deleted', async () => {
    saveDraft(ACCOUNT, {
      ...emptyDraft(ACCOUNT),
      step: 3,
      items: [{ key: 'k1', personId: RAVI, garmentTypeId: PANT, itemName: '', qty: 1, ratePaise: 120000, notes: '' }],
      tailorId: 'e0000000-0000-4000-8000-0000000000ff',
    })
    render(<OrderForm {...props} />)

    expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
    expect(within(tailorGroup()).queryAllByRole('button', { pressed: true })).toHaveLength(0)
  })

  it('asks for just a name when the shop has no tailors listed', async () => {
    const user = userEvent.setup()
    await reachLastStep(user, () => render(<OrderForm {...props} tailors={[]} />))

    expect(screen.queryByRole('group', { name: 'Tailor (optional)' })).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Tailor name (optional)' }), 'Visiting Karigar')
    await user.click(screen.getByRole('button', { name: 'Save order' }))
    expect(lastCall()).toMatchObject({ tailorId: null, tailorName: 'Visiting Karigar' })
  })

  describe('when an order is edited', () => {
    const order = {
      orderId: ORDER,
      slipNo: 1750,
      bookingDate: '2026-12-01',
      deliveryDate: '2026-12-08',
      adjustmentPaise: 0,
      fixedTotalPaise: null,
      notes: '',
      paidPaise: 0,
      items: [{ id: ITEM, personId: RAVI, garmentTypeId: PANT, itemName: 'Pant', qty: 1, ratePaise: 120000, notes: '' }],
    }

    async function toLastStep(user: UserEvent, tailor: { tailorId: string | null; tailorName: string | null }) {
      actions.updateOrderAction.mockReturnValue(new Promise(() => {}))
      render(<OrderForm {...props} mode="edit" order={{ ...order, ...tailor }} baselines={{ [groupKey(RAVI, PANT)]: { [WAIST]: { v: 32, loose: false } } }} />)
      await user.click(screen.getByRole('button', { name: 'Next' }))
      await user.click(screen.getByRole('button', { name: 'Next' }))
    }

    it('shows the order\'s tailor picked, and saves a change of tailor', async () => {
      const user = userEvent.setup()
      await toLastStep(user, { tailorId: RAFIQ, tailorName: 'Rafiq' })

      expect(chip('Rafiq')).toHaveAttribute('aria-pressed', 'true')
      await user.click(chip('Salim'))
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(actions.updateOrderAction).toHaveBeenCalledWith(ORDER, expect.objectContaining({ tailorId: SALIM, tailorName: null }))
    })

    it('shows a one-off name, or the name of a tailor deleted since, under Other', async () => {
      const user = userEvent.setup()
      await toLastStep(user, { tailorId: null, tailorName: 'Imran' })

      expect(chip('Other')).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('textbox', { name: 'Tailor name' })).toHaveValue('Imran')
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(actions.updateOrderAction).toHaveBeenCalledWith(ORDER, expect.objectContaining({ tailorId: null, tailorName: 'Imran' }))
    })
  })
})
