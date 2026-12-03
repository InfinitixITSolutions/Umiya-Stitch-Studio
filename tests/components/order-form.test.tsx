import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster, toast } from 'sonner'
import { OrderForm, type OrderFormProps } from '@/components/order-form/order-form'
import type { OrderInput } from '@/lib/order-schema'

const garments: OrderFormProps['garments'] = [
  { id: 'g-shirt', name: 'Shirt', fields: [{ id: 'f-chest', label: 'Chest', type: 'number', choices: null }] },
  { id: 'g-pant', name: 'Pant', fields: [{ id: 'f-waist', label: 'Waist', type: 'number', choices: null }] },
]

const baseProps = (over: Partial<OrderFormProps> = {}): OrderFormProps => ({
  mode: 'new',
  account: { id: 'a1', mobile: '8238266157', people: [{ id: 'p1', name: 'Maitray' }, { id: 'p2', name: 'Rushi' }] },
  garments,
  current: { p1: { 'g-shirt': { 'f-chest': { v: 33.5, loose: false } } } },
  initialPersonId: 'p1',
  today: '2026-12-03',
  submit: vi.fn(),
  ...over,
})

const DRAFT_KEY = 'umiya:order-draft:a1:v1'

function renderForm(props: OrderFormProps) {
  return render(
    <>
      <OrderForm {...props} />
      <Toaster />
    </>,
  )
}

async function addShirtAt800AndGoToPayment(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add Shirt' }))
  await user.type(screen.getByLabelText('Rate'), '800')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
}

beforeEach(() => localStorage.clear())
// sonner keeps toasts in module state; without this a toast from one test leaks into the next
afterEach(() => toast.dismiss())

it('blocks Next until a garment is added', async () => {
  const user = userEvent.setup()
  renderForm(baseProps())
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Add at least one garment')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add Shirt' })).toBeInTheDocument()
})

it('shows "Same as last time" for a returning customer and saves those measurements', async () => {
  const user = userEvent.setup()
  const submit = vi.fn().mockResolvedValue({ ok: true, data: { orderId: 'o1', slipNo: 1745 } })
  const onSaved = vi.fn()
  renderForm(baseProps({ submit, onSaved }))
  await user.click(screen.getByRole('button', { name: 'Add Shirt' }))
  await user.type(screen.getByLabelText('Rate'), '800')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Same as last time ✓')).toBeInTheDocument()
  expect(screen.getByLabelText('Chest')).toHaveValue('33½')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Save order' }))

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ orderId: 'o1', slipNo: 1745 }))
  const input = submit.mock.calls[0][0] as OrderInput
  expect(input.items).toEqual([
    expect.objectContaining({ personId: 'p1', garmentTypeId: 'g-shirt', qty: 1, ratePaise: 80000, values: { 'f-chest': { v: 33.5, loose: false } } }),
  ])
  expect(input.deliveryDate).toBe('2026-12-10')
  expect(await screen.findByText('Slip #1745 saved')).toBeInTheDocument()
  expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
})

it('keeps everything typed when save fails', async () => {
  const user = userEvent.setup()
  const submit = vi.fn().mockResolvedValue({ ok: false, error: 'network' })
  renderForm(baseProps({ submit }))
  await addShirtAt800AndGoToPayment(user)
  await user.click(screen.getByRole('button', { name: 'Save order' }))
  expect(await screen.findByText('Not saved. Check internet and try again.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save order' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByLabelText('Rate')).toHaveValue('800')
  await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull())
})

it('keeps everything typed when the network throws', async () => {
  const user = userEvent.setup()
  const submit = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
  renderForm(baseProps({ submit }))
  await addShirtAt800AndGoToPayment(user)
  await user.click(screen.getByRole('button', { name: 'Save order' }))
  expect(await screen.findByText('Not saved. Check internet and try again.')).toBeInTheDocument()
})

it('saves once on double tap', async () => {
  const user = userEvent.setup()
  const submit = vi.fn(() => new Promise<never>(() => {}))
  renderForm(baseProps({ submit }))
  await addShirtAt800AndGoToPayment(user)
  const save = screen.getByRole('button', { name: 'Save order' })
  await user.click(save)
  await user.click(save)
  expect(submit).toHaveBeenCalledTimes(1)
})

it('restores a draft after reload', async () => {
  const draft: OrderInput = {
    clientRef: '3f2b8c1e-9a4d-4c7b-8e2f-1a2b3c4d5e6f',
    accountId: 'a1',
    bookingDate: '2026-12-03',
    deliveryDate: '2026-12-13',
    adjustmentPaise: 0,
    notes: '',
    items: [{ personId: 'p2', garmentTypeId: 'g-pant', itemName: null, qty: 2, ratePaise: 120000, values: null, notes: '' }],
    advancePaise: 0,
    advanceMethod: 'cash',
  }
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  renderForm(baseProps())
  expect(await screen.findByText('Continuing your unsaved order')).toBeInTheDocument()
  expect(screen.getByText('Pant · Rushi')).toBeInTheDocument()
  expect(screen.getByLabelText('Rate')).toHaveValue('1200')
})
