import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GarmentMeasureForm } from '@/components/garment-measure-form'
import type { FieldDef } from '@/lib/measurement-values'

const fields: FieldDef[] = [
  { id: 'f-chest', label: 'Chest', type: 'number', choices: null },
  { id: 'f-seat', label: 'Seat', type: 'number', choices: null },
  { id: 'f-collar', label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'] },
  { id: 'f-note', label: 'Note', type: 'text', choices: null },
]

it('renders fields in order, with chips for choice fields', () => {
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={() => {}} />)
  const text = document.body.textContent ?? ''
  const at = (label: string) => text.indexOf(label)
  expect(at('Chest')).toBeLessThan(at('Seat'))
  expect(at('Seat')).toBeLessThan(at('Collar type'))
  expect(at('Collar type')).toBeLessThan(at('Note'))

  const collar = screen.getByRole('group', { name: 'Collar type' })
  expect(within(collar).getByRole('button', { name: 'Chinese' })).toBeInTheDocument()
  expect(within(collar).getByRole('button', { name: 'Regular' })).toBeInTheDocument()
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
  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
  expect(screen.getByLabelText('Chest')).toHaveFocus()
})

it('starts from the current measurements and can clear a choice', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(
    <GarmentMeasureForm
      fields={fields}
      initial={{ 'f-chest': { v: 39.5, loose: true }, 'f-collar': { c: 'Regular' }, 'f-note': { t: 'slim fit' } }}
      onSubmit={onSubmit}
    />,
  )
  expect(screen.getByLabelText('Chest')).toHaveValue('39.5+')
  expect(screen.getByLabelText('Note')).toHaveValue('slim fit')
  const regular = screen.getByRole('button', { name: 'Regular' })
  expect(regular).toHaveAttribute('aria-pressed', 'true')

  await user.click(regular)
  await user.click(screen.getByRole('button', { name: 'Save measurements' }))
  expect(onSubmit).toHaveBeenCalledWith({ 'f-chest': { v: 39.5, loose: true }, 'f-note': { t: 'slim fit' } })
})

it('asks for at least one measurement', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={onSubmit} />)

  await user.click(screen.getByRole('button', { name: 'Save measurements' }))

  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByText('Enter at least one measurement.')).toBeInTheDocument()
})

it('moves to the next field on Enter instead of saving', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  render(<GarmentMeasureForm fields={fields} initial={{}} onSubmit={onSubmit} />)

  await user.type(screen.getByLabelText('Chest'), '40{Enter}')

  expect(screen.getByLabelText('Seat')).toHaveFocus()
  expect(onSubmit).not.toHaveBeenCalled()
})
