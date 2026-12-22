import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeliveredSwitch } from '@/app/(app)/orders/[orderId]/delivered-switch'
import { OrderBar } from '@/app/(app)/orders/[orderId]/order-bar'
import { OrderMenu } from '@/app/(app)/orders/[orderId]/order-menu'
import { PaymentList } from '@/app/(app)/orders/[orderId]/payment-list'
import { StatusStepper } from '@/app/(app)/orders/[orderId]/status-stepper'
import { todayIso } from '@/lib/dates'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const actions = vi.hoisted(() => ({
  setStatusAction: vi.fn(),
  markItemDeliveredAction: vi.fn(),
  addPaymentAction: vi.fn(),
  deletePaymentAction: vi.fn(),
  deleteOrderAction: vi.fn(),
}))
vi.mock('@/app/(app)/orders/actions', () => actions)
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const ORDER = 'f0000000-0000-4000-8000-000000000001'
const ITEM = 'f0000000-0000-4000-8000-000000000002'
const PAYMENT = 'f0000000-0000-4000-8000-000000000003'
/** An action that is still running: what the screen shows while saving. */
const stillSaving = () => new Promise(() => {})

beforeEach(() => vi.clearAllMocks())

describe('Add payment', () => {
  async function openSheet(duePaise: number) {
    const user = userEvent.setup()
    render(<OrderBar orderId={ORDER} duePaise={duePaise} canEdit />)
    await user.click(screen.getByRole('button', { name: 'Add payment' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add payment' })
    return { user, sheet, amount: within(sheet).getByRole('textbox', { name: 'Amount' }) }
  }

  it('starts with what is left to pay, and saves the payment', async () => {
    actions.addPaymentAction.mockResolvedValue({ ok: true, data: null })
    const { user, sheet, amount } = await openSheet(180000)
    expect(amount).toHaveValue('1800')

    await user.clear(amount)
    await user.type(amount, '500')
    await user.click(within(sheet).getByRole('button', { name: 'UPI' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save payment' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('₹500 payment saved'))
    expect(actions.addPaymentAction).toHaveBeenCalledWith(ORDER, { amountPaise: 50000, method: 'upi', paidOn: todayIso(), note: '' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('says when a payment is more than what is due, and keeps it when saving fails', async () => {
    actions.addPaymentAction.mockResolvedValue({ ok: false, error: 'failed' })
    const { user, sheet, amount } = await openSheet(130000)

    await user.clear(amount)
    await user.type(amount, '2000')
    expect(within(sheet).getByText('₹700 more than what is due')).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Save payment' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    expect(screen.getByRole('dialog', { name: 'Add payment' })).toBeInTheDocument()
    expect(amount).toHaveValue('2000')
  })

  it('asks for the amount', async () => {
    const { user, sheet, amount } = await openSheet(0)
    expect(amount).toHaveValue('')

    await user.click(within(sheet).getByRole('button', { name: 'Save payment' }))

    expect(within(sheet).getByText('Enter the amount paid')).toBeInTheDocument()
    expect(amount).toHaveFocus()
    expect(actions.addPaymentAction).not.toHaveBeenCalled()
  })

  it('hides Edit when the order is locked', () => {
    render(<OrderBar orderId={ORDER} duePaise={0} canEdit={false} />)
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add payment' })).toBeInTheDocument()
  })
})

describe('StatusStepper', () => {
  const stepper = (status: 'booked' | 'ready' | 'delivered', duePaise = 0, unpriced = false) => (
    <StatusStepper orderId={ORDER} slipNo={1750} status={status} duePaise={duePaise} unpriced={unpriced} deliveredOn={null} />
  )

  it('moves the order on with one tap', async () => {
    actions.setStatusAction.mockReturnValue(stillSaving())
    const user = userEvent.setup()
    render(stepper('booked'))
    expect(screen.getByRole('button', { name: 'Booked' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Ready' }))

    expect(actions.setStatusAction).toHaveBeenCalledWith(ORDER, 'ready')
    expect(screen.getByRole('button', { name: 'Ready' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reminds what is still due when the order is delivered', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(stepper('ready', 130000))

    await user.click(screen.getByRole('button', { name: 'Delivered' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slip #1750 delivered. ₹1,300 is still due.'))
  })

  it('asks before delivering an order with no amount, because it cannot be edited afterwards', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(stepper('ready', 0, true))

    await user.click(screen.getByRole('button', { name: 'Delivered' }))
    const sheet = await screen.findByRole('dialog', { name: 'Deliver without an amount?' })
    expect(actions.setStatusAction).not.toHaveBeenCalled()
    await user.click(within(sheet).getByRole('button', { name: 'Deliver anyway' }))

    await waitFor(() => expect(actions.setStatusAction).toHaveBeenCalledWith(ORDER, 'delivered'))
  })

  it('does not ask about the amount when moving to Ready', async () => {
    actions.setStatusAction.mockReturnValue(stillSaving())
    const user = userEvent.setup()
    render(stepper('booked', 0, true))

    await user.click(screen.getByRole('button', { name: 'Ready' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(actions.setStatusAction).toHaveBeenCalledWith(ORDER, 'ready')
  })

  it('asks before undoing a delivery', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(stepper('delivered'))

    await user.click(screen.getByRole('button', { name: 'Ready' }))
    const sheet = await screen.findByRole('dialog', { name: 'Undo delivery?' })
    expect(actions.setStatusAction).not.toHaveBeenCalled()
    await user.click(within(sheet).getByRole('button', { name: 'Undo delivery' }))

    await waitFor(() => expect(actions.setStatusAction).toHaveBeenCalledWith(ORDER, 'ready'))
  })

  it('goes back to Booked from Delivered through Ready', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(stepper('delivered'))

    await user.click(screen.getByRole('button', { name: 'Booked' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Undo delivery?' })).getByRole('button', { name: 'Undo delivery' }))

    await waitFor(() => expect(actions.setStatusAction).toHaveBeenCalledTimes(2))
    expect(actions.setStatusAction.mock.calls).toEqual([
      [ORDER, 'ready'],
      [ORDER, 'booked'],
    ])
  })

  it('says why a change was not saved', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: false, error: 'bad_status_change' })
    const user = userEvent.setup()
    render(stepper('booked'))

    await user.click(screen.getByRole('button', { name: 'Ready' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This order was changed on another phone. Check it and try again.'))
  })
})

describe('DeliveredSwitch', () => {
  it('marks one piece delivered', async () => {
    actions.markItemDeliveredAction.mockReturnValue(stillSaving())
    const user = userEvent.setup()
    render(<DeliveredSwitch itemId={ITEM} deliveredAt={null} />)

    await user.click(screen.getByRole('switch', { name: 'Delivered' }))

    expect(actions.markItemDeliveredAction).toHaveBeenCalledWith(ITEM, true)
    expect(screen.getByRole('switch', { name: 'Delivered' })).toBeChecked()
  })

  it('shows the day a piece was delivered, and can undo it', async () => {
    actions.markItemDeliveredAction.mockReturnValue(stillSaving())
    const user = userEvent.setup()
    render(<DeliveredSwitch itemId={ITEM} deliveredAt="2026-12-05T06:30:00Z" />)
    expect(screen.getByRole('switch', { name: 'Delivered' })).toHaveAccessibleDescription(/5 Dec/)

    await user.click(screen.getByRole('switch', { name: 'Delivered' }))

    expect(actions.markItemDeliveredAction).toHaveBeenCalledWith(ITEM, false)
  })
})

describe('PaymentList', () => {
  const advance = { id: PAYMENT, amountPaise: 100000, method: 'cash' as const, paidOn: '2026-12-04', note: 'Advance' }

  it('lists payments and asks before deleting one', async () => {
    actions.deletePaymentAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(<PaymentList payments={[advance]} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('₹1,000')
    expect(screen.getByRole('listitem')).toHaveTextContent('Cash')
    expect(screen.getByRole('listitem')).toHaveTextContent('Advance')

    await user.click(screen.getByRole('button', { name: 'Delete ₹1,000 payment' }))
    const sheet = await screen.findByRole('dialog', { name: 'Delete ₹1,000 payment?' })
    expect(actions.deletePaymentAction).not.toHaveBeenCalled()
    await user.click(within(sheet).getByRole('button', { name: 'Delete payment' }))

    await waitFor(() => expect(actions.deletePaymentAction).toHaveBeenCalledWith(PAYMENT))
    expect(toast.success).toHaveBeenCalledWith('Payment deleted')
  })

  it('says when there are no payments', () => {
    render(<PaymentList payments={[]} />)
    expect(screen.getByText('No payments yet')).toBeInTheDocument()
  })
})

describe('OrderMenu', () => {
  it('cancels an order only after asking, with a clear way to keep it', async () => {
    actions.setStatusAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(<OrderMenu orderId={ORDER} slipNo={1750} paidPaise={100000} canCancel />)

    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }))
    const sheet = await screen.findByRole('dialog', { name: 'Cancel slip #1750?' })
    expect(sheet).toHaveTextContent('₹1,000 was paid on this order.')
    expect(within(sheet).getByRole('button', { name: 'Keep order' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Cancel order' }))

    await waitFor(() => expect(actions.setStatusAction).toHaveBeenCalledWith(ORDER, 'cancelled'))
    expect(toast.success).toHaveBeenCalledWith('Slip #1750 cancelled')
  })

  it('deletes an order for good only after asking, then goes back to the orders list', async () => {
    actions.deleteOrderAction.mockResolvedValue({ ok: true, data: null })
    const user = userEvent.setup()
    render(<OrderMenu orderId={ORDER} slipNo={1750} paidPaise={100000} canCancel />)

    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(await screen.findByRole('button', { name: 'Delete order' }))
    const sheet = await screen.findByRole('dialog', { name: 'Delete slip #1750?' })
    expect(sheet).toHaveTextContent("This can't be undone")
    expect(sheet).toHaveTextContent('₹1,000 of payments')
    expect(actions.deleteOrderAction).not.toHaveBeenCalled()
    await user.click(within(sheet).getByRole('button', { name: 'Delete order' }))

    await waitFor(() => expect(actions.deleteOrderAction).toHaveBeenCalledWith(ORDER))
    expect(toast.success).toHaveBeenCalledWith('Slip #1750 deleted')
    expect(router.replace).toHaveBeenCalledWith('/orders')
  })

  it('keeps the order and says so when deleting fails', async () => {
    actions.deleteOrderAction.mockResolvedValue({ ok: false, error: 'failed' })
    const user = userEvent.setup()
    render(<OrderMenu orderId={ORDER} slipNo={1750} paidPaise={0} canCancel />)

    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(await screen.findByRole('button', { name: 'Delete order' }))
    const sheet = await screen.findByRole('dialog', { name: 'Delete slip #1750?' })
    await user.click(within(sheet).getByRole('button', { name: 'Delete order' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('offers only Delete on a delivered or cancelled order', async () => {
    const user = userEvent.setup()
    render(<OrderMenu orderId={ORDER} slipNo={1750} paidPaise={0} canCancel={false} />)

    await user.click(screen.getByRole('button', { name: 'More' }))
    expect(await screen.findByRole('button', { name: 'Delete order' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument()
  })
})
