import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Activity, useState } from 'react'
import { BalanceBadge } from '@/components/balance-badge'
import { BottomNav } from '@/components/bottom-nav'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { MeasureInput } from '@/components/measure-input'
import { MoneyInput } from '@/components/money-input'
import { SubmitButton } from '@/components/submit-button'

const route = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }))

describe('MeasureInput', () => {
  it('applies chips and validates', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<MeasureInput label="Chest" value="39" onChange={onChange} />)
    await user.click(screen.getByLabelText('Chest'))
    await user.click(screen.getByRole('button', { name: '.5' }))
    expect(onChange).toHaveBeenLastCalledWith('39.5')
    rerender(<MeasureInput label="Chest" value="39.3" onChange={onChange} />)
    await user.tab()
    expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
    expect(screen.getByLabelText('Chest')).toHaveAttribute('inputmode', 'decimal')
  })

  it('shows chips only while focused and keeps the keyboard on the field', async () => {
    const user = userEvent.setup()
    function Field() {
      const [value, setValue] = useState('19.5')
      return <MeasureInput label="Waist" value={value} onChange={setValue} />
    }
    render(<Field />)
    expect(screen.queryByRole('button', { name: '+' })).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('Waist'))
    await user.click(screen.getByRole('button', { name: '+' }))
    expect(screen.getByLabelText('Waist')).toHaveValue('19.5+')
    expect(screen.getByLabelText('Waist')).toHaveFocus()

    await user.tab()
    expect(screen.queryByRole('button', { name: '+' })).not.toBeInTheDocument()
  })

  it('writes a typed value tidily when leaving the field', async () => {
    const user = userEvent.setup()
    function Field() {
      const [value, setValue] = useState('')
      return <MeasureInput label="Seat" value={value} onChange={setValue} />
    }
    render(<Field />)
    await user.type(screen.getByLabelText('Seat'), '40.50')
    await user.tab()
    expect(screen.getByLabelText('Seat')).toHaveValue('40.5')
    expect(screen.queryByText('Use a number like 39, 39.25, 39.5 or 39.75')).not.toBeInTheDocument()
  })
})

describe('MoneyInput', () => {
  it('reports paise', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<MoneyInput label="Advance" valuePaise={null} onChange={onChange} />)
    await user.type(screen.getByLabelText('Advance'), '1250')
    expect(onChange).toHaveBeenLastCalledWith(125000)
    expect(screen.getByLabelText('Advance')).toHaveAttribute('inputmode', 'decimal')
  })

  it('ignores keys that are not part of an amount and reports empty as null', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<MoneyInput label="Rate" valuePaise={50000} onChange={onChange} />)
    const input = screen.getByLabelText('Rate')
    expect(input).toHaveValue('500')
    await user.type(input, 'a')
    expect(input).toHaveValue('500')
    await user.clear(input)
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('shows a new value given by the form', () => {
    const { rerender } = render(<MoneyInput label="Rate" valuePaise={50000} onChange={() => {}} />)
    rerender(<MoneyInput label="Rate" valuePaise={72050} onChange={() => {}} />)
    expect(screen.getByLabelText('Rate')).toHaveValue('720.50')
  })
})

describe('SubmitButton', () => {
  it('ignores taps while pending', async () => {
    const user = userEvent.setup()
    const onPress = vi.fn()
    render(
      <SubmitButton type="button" pending onPress={onPress}>
        Save order
      </SubmitButton>,
    )
    const button = screen.getByRole('button', { name: /Save order/ })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(onPress).not.toHaveBeenCalled()
  })

  it('ignores a quick second tap', async () => {
    const user = userEvent.setup()
    const onPress = vi.fn()
    render(
      <SubmitButton type="button" pending={false} onPress={onPress}>
        Save order
      </SubmitButton>,
    )
    await user.dblClick(screen.getByRole('button', { name: 'Save order' }))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})

describe('BalanceBadge', () => {
  it('shows due, paid and refund', () => {
    const { rerender } = render(<BalanceBadge totalPaise={100000} paidPaise={40000} />)
    expect(screen.getByText('₹600 due')).toBeInTheDocument()
    rerender(<BalanceBadge totalPaise={100000} paidPaise={100000} />)
    expect(screen.getByText('Paid')).toBeInTheDocument()
    rerender(<BalanceBadge totalPaise={100000} paidPaise={120000} />)
    expect(screen.getByText('Refund due ₹200')).toBeInTheDocument()
  })
})

describe('ConfirmSheet', () => {
  it('asks before acting', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <ConfirmSheet
        open
        title="Delete payment?"
        message="₹500 paid on 3 Dec will be removed."
        confirmLabel="Delete payment"
        destructive
        onConfirm={onConfirm}
        onOpenChange={onOpenChange}
      />,
    )
    expect(screen.getByText('Delete payment?')).toBeInTheDocument()
    expect(screen.getByText('₹500 paid on 3 Dec will be removed.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete payment' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
  })

  it('closes when the page is left, so it is not still open on return', () => {
    const onOpenChange = vi.fn()
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ConfirmSheet
          open
          title="Archive Riya?"
          message="Her orders stay."
          confirmLabel="Archive"
          onConfirm={() => {}}
          onOpenChange={onOpenChange}
        />
      </Activity>
    )
    const { rerender } = render(page('visible'))
    expect(onOpenChange).not.toHaveBeenCalled()
    rerender(page('hidden'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('BottomNav', () => {
  it('marks the current page and hides on inner pages', () => {
    route.pathname = '/settings'
    const { rerender } = render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'New order' })).toHaveAttribute('href', '/orders/new')

    route.pathname = '/orders/new'
    rerender(<BottomNav />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('has Orders as the middle tab, with the New order + button next to it, shown on the Orders page', () => {
    route.pathname = '/orders'
    render(<BottomNav />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    // The + button has no text, only a name; it floats above Orders.
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('aria-label') ?? link.textContent)).toEqual([
      'Home',
      'Orders',
      'New order',
      'Settings',
    ])
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('href', '/orders')
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('is not marked as on Orders anywhere else, and hides on one order', () => {
    route.pathname = '/'
    const { rerender } = render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Orders' })).not.toHaveAttribute('aria-current')

    route.pathname = '/orders/f0000000-0000-4000-8000-000000000001'
    rerender(<BottomNav />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
