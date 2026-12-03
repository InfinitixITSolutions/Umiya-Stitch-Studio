import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MeasureInput } from '@/components/measure-input'
import { MoneyInput } from '@/components/money-input'
import { SubmitButton } from '@/components/submit-button'
import { BalanceBadge } from '@/components/balance-badge'

it('MeasureInput applies chips and validates', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  const { rerender } = render(<MeasureInput label="Chest" value="39" onChange={onChange} />)
  await user.click(screen.getByLabelText('Chest'))
  await user.click(screen.getByRole('button', { name: '½' }))
  expect(onChange).toHaveBeenLastCalledWith('39½')
  rerender(<MeasureInput label="Chest" value="39.3" onChange={onChange} />)
  await user.click(screen.getByLabelText('Chest'))
  await user.tab()
  expect(screen.getByText('Use a whole number with ¼, ½ or ¾')).toBeInTheDocument()
  expect(screen.getByLabelText('Chest')).toHaveAttribute('inputmode', 'decimal')
})

it('MeasureInput shows no error for a blank field', async () => {
  const user = userEvent.setup()
  render(<MeasureInput label="Seat" value="" onChange={() => {}} />)
  await user.click(screen.getByLabelText('Seat'))
  await user.tab()
  expect(screen.queryByText('Use a whole number with ¼, ½ or ¾')).not.toBeInTheDocument()
})

it('MeasureInput focus ring is dark grey-blue; red border only on error', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<MeasureInput label="Shoulder" value="18" onChange={() => {}} />)
  const input = screen.getByLabelText('Shoulder')
  expect(input).toHaveClass('focus:ring-slate-700')
  expect(input.className).not.toMatch(/ring-primary|border-primary/)
  await user.click(input)
  expect(input).not.toHaveClass('border-destructive')

  rerender(<MeasureInput label="Shoulder" value="39.3" onChange={() => {}} />)
  await user.click(input)
  await user.tab()
  expect(input).toHaveClass('border-destructive')
})

it('MoneyInput focus ring is dark grey-blue, not red', () => {
  render(<MoneyInput label="Rate" valuePaise={80000} onChange={() => {}} />)
  const box = screen.getByLabelText('Rate').parentElement!
  expect(box).toHaveClass('focus-within:ring-slate-700')
  expect(box.className).not.toMatch(/ring-primary/)
})

it('MoneyInput reports paise', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<MoneyInput label="Rate" valuePaise={null} onChange={onChange} />)
  await user.type(screen.getByLabelText('Rate'), '1250')
  expect(onChange).toHaveBeenLastCalledWith(125000)
  expect(screen.getByLabelText('Rate')).toHaveAttribute('inputmode', 'decimal')
})

it('SubmitButton ignores taps while pending', async () => {
  const user = userEvent.setup()
  const onPress = vi.fn()
  render(<SubmitButton pending onPress={onPress}>Save order</SubmitButton>)
  const button = screen.getByRole('button', { name: /Save order/ })
  expect(button).toBeDisabled()
  await user.click(button)
  expect(onPress).not.toHaveBeenCalled()
})

it('BalanceBadge texts', () => {
  const { rerender } = render(<BalanceBadge totalPaise={100000} paidPaise={40000} />)
  expect(screen.getByText('₹600 due')).toBeInTheDocument()
  rerender(<BalanceBadge totalPaise={100000} paidPaise={100000} />)
  expect(screen.getByText('Paid')).toBeInTheDocument()
  rerender(<BalanceBadge totalPaise={100000} paidPaise={120000} />)
  expect(screen.getByText('Refund due ₹200')).toBeInTheDocument()
})
