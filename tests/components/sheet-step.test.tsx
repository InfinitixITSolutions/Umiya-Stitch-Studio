import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { SheetStep } from '@/components/order-form/sheet-step'
import type { FieldDef, GarmentDef } from '@/lib/measurement-values'
import { sheetGroups } from '@/lib/order-draft'

const field = (id: string, label: string): FieldDef => ({ id, label, type: 'number', choices: null })
const garments: GarmentDef[] = [
  { id: 'kurta', name: 'Kurta', fields: [field('kl', 'Length')] },
  { id: 'pant', name: 'Pant', fields: [field('pl', 'Length'), field('pw', 'Waist')] },
  { id: 'shirt', name: 'Shirt', fields: [field('sl', 'Length'), field('sc', 'Chest')] },
  { id: 'cap', name: 'Cap', fields: [] },
]
const ravi = { id: 'ravi', name: 'Ravi' }
const meera = { id: 'meera', name: 'Meera' }

function Harness({ people = [ravi], showInvalid = false }: { people?: { id: string; name: string }[]; showInvalid?: boolean }) {
  const [active, setActive] = useState(people[0].id)
  const [texts, setTexts] = useState<Record<string, Record<string, string>>>({})
  return (
    <SheetStep
      formId="f"
      headingRef={null}
      people={people}
      activePersonId={active}
      groups={sheetGroups(active, garments)}
      textsOf={(group) => texts[group.key] ?? {}}
      showInvalid={showInvalid}
      fieldErrors={{}}
      onActivePerson={setActive}
      onChange={(key, id, text) => setTexts((current) => ({ ...current, [key]: { ...current[key], [id]: text } }))}
    />
  )
}
const box = (region: string, name: string) => within(screen.getByRole('region', { name: region })).getByRole('textbox', { name })

it('shows every garment open: blocks for several measurements, one box each for the others', () => {
  render(<Harness />)
  expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['Pant', 'Shirt', 'Other garments'])
  expect(box('Shirt', 'Chest')).toBeVisible()
  expect(box('Other garments', 'Kurta')).toBeVisible()
  expect(screen.queryByText('Cap')).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Measurements for' })).not.toBeInTheDocument()
})

it('moves through the whole page with the keypad, from one block to the next', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.type(box('Pant', 'Waist'), '30.5{Enter}')
  expect(box('Shirt', 'Length')).toHaveFocus()
  await user.type(box('Shirt', 'Chest'), '33.5{Enter}')
  expect(box('Other garments', 'Kurta')).toHaveFocus()
})

it('has one sheet per family member', async () => {
  const user = userEvent.setup()
  render(<Harness people={[ravi, meera]} />)
  await user.type(box('Shirt', 'Chest'), '33.5')
  await user.click(screen.getByRole('button', { name: 'Meera' }))
  expect(box('Shirt', 'Chest')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Ravi' }))
  expect(box('Shirt', 'Chest')).toHaveValue('33.5')
})

it('says what is wrong with a number it cannot read', async () => {
  const user = userEvent.setup()
  render(<Harness showInvalid />)
  await user.type(box('Other garments', 'Kurta'), '39.3')
  expect(screen.getByText('Use a number like 39, 39.25, 39.5 or 39.75')).toBeInTheDocument()
})
