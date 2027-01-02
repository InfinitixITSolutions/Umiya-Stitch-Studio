import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { QuantityList } from '@/components/order-form/quantity-list'
import type { DraftItem } from '@/lib/order-draft'
import type { PricingMode } from '@/lib/order-schema'

const garments = [
  { id: 'shirt', name: 'Shirt', fields: [] },
  { id: 'kurta', name: 'Kurta', fields: [] },
]
const ravi = { id: 'ravi', name: 'Ravi' }
const meera = { id: 'meera', name: 'Meera' }
const line = (over: Partial<DraftItem> = {}): DraftItem => ({
  key: 'k1',
  personId: 'ravi',
  garmentTypeId: 'shirt',
  itemName: 'Shirt',
  qty: 2,
  ratePaise: 80000,
  notes: '',
  ...over,
})

type HarnessProps = {
  start?: DraftItem[]
  people?: { id: string; name: string }[]
  pricing?: PricingMode
  errors?: Record<string, string>
}

function Harness({ start = [], people = [ravi], pricing = 'item', errors = {} }: HarnessProps) {
  const [items, setItems] = useState(start)
  const [active, setActive] = useState('ravi')
  const add = (garmentTypeId: string | null, qty: number) =>
    setItems((now) => [...now, line({ key: `n${now.length}`, personId: active, garmentTypeId, itemName: '', qty, ratePaise: null })])
  const remove = (key: string) => setItems((now) => now.filter((item) => item.key !== key))
  const change = (key: string, patch: Partial<DraftItem>) =>
    setItems((now) => now.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  return (
    <QuantityList
      formId="f"
      headingRef={null}
      items={items}
      pricing={pricing}
      people={people}
      personNames={{ ravi: 'Ravi', meera: 'Meera' }}
      garments={garments}
      activePersonId={active}
      errors={errors}
      focusKey={null}
      onActivePerson={setActive}
      onQty={(garmentTypeId, key, qty) => (key === null ? add(garmentTypeId, qty) : qty < 1 ? remove(key) : change(key, { qty }))}
      onAddOther={() => add(null, 1)}
      onChange={change}
      onRemove={remove}
    />
  )
}
const row = (name: string) => within(screen.getByRole('group', { name }))
const qty = (name: string) => row(name).getByRole<HTMLInputElement>('textbox', { name: 'Quantity' })
/** What the box reads: a 0 is its placeholder. */
const shownQty = (name: string) => qty(name).value || qty(name).placeholder

it('starts every garment at 0, and opens its rate and note once it is ordered', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  expect(shownQty('Shirt')).toBe('0')
  expect(row('Shirt').getByRole('button', { name: 'Decrease quantity' })).toBeDisabled()
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()

  await user.click(row('Shirt').getByRole('button', { name: 'Increase quantity' }))
  expect(qty('Shirt')).toHaveValue('1')
  expect(row('Shirt').getByRole('textbox', { name: 'Rate (optional)' })).toBeVisible()
  expect(row('Shirt').getByRole('textbox', { name: 'Note (optional)' })).toBeVisible()

  await user.click(row('Shirt').getByRole('button', { name: 'Decrease quantity' }))
  expect(shownQty('Shirt')).toBe('0')
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
})

it('gives the digit that was typed, wherever in the box the tap landed', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.type(qty('Shirt'), '2', { initialSelectionStart: 0, initialSelectionEnd: 0 })
  expect(qty('Shirt')).toHaveValue('2')
})

it('takes a garment off when its quantity is emptied', async () => {
  const user = userEvent.setup()
  render(<Harness start={[line()]} />)
  await user.clear(qty('Shirt'))
  expect(row('Shirt').getByRole('textbox', { name: 'Rate (optional)' })).toBeVisible() // still typing
  await user.tab()
  expect(shownQty('Shirt')).toBe('0')
  expect(screen.queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
})

it('takes a typed quantity from 0, two digits included, without losing the focus', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.clear(qty('Shirt'))
  await user.type(qty('Shirt'), '12')
  expect(qty('Shirt')).toHaveValue('12')
  expect(qty('Shirt')).toHaveFocus()
})

it('has no rate when the shop prices one total per order', () => {
  render(<Harness start={[line()]} pricing="total" />)
  expect(row('Shirt').queryByRole('textbox', { name: 'Rate (optional)' })).not.toBeInTheDocument()
  expect(row('Shirt').getByRole('textbox', { name: 'Note (optional)' })).toBeVisible()
})

it('keeps the lines of other family members in sight', async () => {
  const user = userEvent.setup()
  render(<Harness start={[line()]} people={[ravi, meera]} />)
  await user.click(screen.getByRole('button', { name: 'Meera' }))
  expect(shownQty('Shirt for Meera')).toBe('0')
  expect(screen.getByRole('list', { name: 'Also on this order' })).toHaveTextContent('Shirt ×2 · Ravi')
})

it('shows a garment that was archived after the order was booked', () => {
  render(<Harness start={[line({ garmentTypeId: 'safari', itemName: 'Safari', qty: 1 })]} />)
  expect(qty('Safari')).toHaveValue('1')
})

it('adds and removes an Other line, and says when nothing is ordered', async () => {
  const user = userEvent.setup()
  render(<Harness errors={{ items: 'Add at least one garment' }} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one garment')
  await user.click(screen.getByRole('button', { name: 'Other item' }))
  await user.type(screen.getByRole('textbox', { name: 'Item name' }), 'Alteration')
  await user.click(screen.getByRole('button', { name: 'Remove Alteration' }))
  expect(screen.queryByRole('textbox', { name: 'Item name' })).not.toBeInTheDocument()
})
