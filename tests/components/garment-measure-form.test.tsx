import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GarmentMeasureForm } from '@/components/garment-measure-form'
import type { FieldDef } from '@/lib/garments'

const fields: FieldDef[] = [
  { id: 'f-chest', label: 'Chest', type: 'number', choices: null },
  { id: 'f-seat', label: 'Seat', type: 'number', choices: null },
  { id: 'f-collar', label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'] },
  { id: 'f-note', label: 'Pocket note', type: 'text', choices: null },
]

it('renders fields in order, with chips for choice fields', () => {
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={() => {}} />)
  const labels = screen.getAllByText(/^(Chest|Seat|Collar type|Pocket note)$/).map((el) => el.textContent)
  expect(labels).toEqual(['Chest', 'Seat', 'Collar type', 'Pocket note'])
  expect(screen.getByRole('button', { name: 'Chinese' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Regular' })).toBeInTheDocument()
})

it('prefills from stored values in shop notation', () => {
  render(
    <GarmentMeasureForm
      fields={fields}
      initial={{ 'f-chest': { v: 33.5, loose: true }, 'f-collar': { c: 'Regular' }, 'f-note': { t: 'Two pockets' } }}
      onSubmit={() => {}}
    />,
  )
  expect(screen.getByLabelText('Chest')).toHaveValue('33½+')
  expect(screen.getByRole('button', { name: 'Regular' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('Pocket note')).toHaveValue('Two pockets')
})

it('returns only filled fields in stored shape', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={onSubmit} />)
  await user.type(screen.getByLabelText('Chest'), '33½')
  await user.click(screen.getByRole('button', { name: 'Chinese' }))
  await user.click(screen.getByRole('button', { name: 'Save measurements' }))
  expect(onSubmit).toHaveBeenCalledWith({ 'f-chest': { v: 33.5, loose: false }, 'f-collar': { c: 'Chinese' } })
})

it('blocks submit when a number field is invalid', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={onSubmit} />)
  await user.type(screen.getByLabelText('Chest'), '33.3')
  await user.click(screen.getByRole('button', { name: 'Save measurements' }))
  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByText('Use a whole number with ¼, ½ or ¾')).toBeInTheDocument()
})

it('reports live values and validity when used inside the order form', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{}} onChange={onChange} />)
  expect(screen.queryByRole('button', { name: 'Save measurements' })).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Seat'), '39')
  expect(onChange).toHaveBeenLastCalledWith({ 'f-seat': { v: 39, loose: false } }, true)
  await user.type(screen.getByLabelText('Seat'), '.3')
  expect(onChange).toHaveBeenLastCalledWith({}, false)
})

it('still shows a saved option that was later removed in Settings, and can clear it', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{ 'f-collar': { c: 'Band' } }} onSubmit={onSubmit} />)
  const old = screen.getByRole('button', { name: 'Band (old)' })
  expect(old).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Regular' }))
  expect(screen.queryByRole('button', { name: 'Band (old)' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save measurements' }))
  expect(onSubmit).toHaveBeenCalledWith({ 'f-collar': { c: 'Regular' } })
})
