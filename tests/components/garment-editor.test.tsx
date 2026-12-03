import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster, toast } from 'sonner'
import { GarmentEditor, type GarmentEditorProps } from '@/components/settings/garment-editor'

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
const num = (id: string, label: string, archived = false) => ({ id, label, type: 'number' as const, choices: null, archived })

const props = (over: Partial<GarmentEditorProps> = {}): GarmentEditorProps => ({
  garment: { id: 'g-shirt', name: 'Shirt' },
  otherGarmentNames: ['Pant', 'Koti'],
  fields: [
    num('s-len', 'Length'),
    num('s-che', 'Chest'),
    num('s-sto', 'Stomach'),
    { id: 's-type', label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'], archived: false },
    { id: 's-old', label: 'Old note', type: 'text', choices: null, archived: true },
  ],
  onRename: vi.fn(() => ok(null)),
  onReorderFields: vi.fn(() => ok(null)),
  onAddField: vi.fn(() => ok({ id: 'f-new' })),
  onUpdateField: vi.fn(() => ok(null)),
  onArchiveField: vi.fn(() => ok(null)),
  onRestoreField: vi.fn(() => ok(null)),
  ...over,
})

const renderEditor = (p: GarmentEditorProps) =>
  render(
    <>
      <GarmentEditor {...p} />
      <Toaster />
    </>,
  )

afterEach(() => toast.dismiss())

it('shows the garment and its active fields in order with their type', () => {
  renderEditor(props())
  expect(screen.getByRole('heading', { name: 'Shirt' })).toBeInTheDocument()
  const rows = screen.getAllByRole('button', { name: /^Edit / })
  expect(rows.map((r) => r.textContent)).toEqual(['LengthNumber', 'ChestNumber', 'StomachNumber', 'Collar typeChoice · 2 options'])
  expect(screen.queryByText('Old note')).not.toBeInTheDocument()
})

it('renames the garment, refusing another garment’s name', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: 'Rename' }))
  const input = screen.getByLabelText('Garment name')
  await user.clear(input)
  await user.type(input, 'pant')
  await user.click(screen.getByRole('button', { name: 'Save name' }))
  expect(screen.getByText('Pant already exists')).toBeInTheDocument()
  await user.clear(input)
  await user.type(input, 'Formal shirt')
  await user.click(screen.getByRole('button', { name: 'Save name' }))
  expect(p.onRename).toHaveBeenCalledWith('Formal shirt')
})

it('moves a field up', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  expect(screen.getByRole('button', { name: 'Move Length up' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Move Collar type up' }))
  expect(p.onReorderFields).toHaveBeenCalledWith(['s-len', 's-che', 's-type', 's-sto'])
})

it('adds a number field (Number is the default type)', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: '+ Add field' }))
  expect(screen.getByRole('button', { name: 'Number' })).toHaveAttribute('aria-pressed', 'true')
  await user.type(screen.getByLabelText('Field name'), 'Hip')
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(p.onAddField).toHaveBeenCalledWith({ label: 'Hip', type: 'number', choices: null })
  expect(screen.queryByLabelText('Field name')).not.toBeInTheDocument()
})

it('adds a choice field with options as chips', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: '+ Add field' }))
  await user.type(screen.getByLabelText('Field name'), 'Pocket')
  await user.click(screen.getByRole('button', { name: 'Choice' }))
  await user.type(screen.getByLabelText('New option'), 'One{Enter}')
  await user.type(screen.getByLabelText('New option'), 'Two')
  await user.click(screen.getByRole('button', { name: 'Add option' }))
  await user.type(screen.getByLabelText('New option'), 'None{Enter}')
  expect(screen.getByLabelText('New option')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Remove Two' }))
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(p.onAddField).toHaveBeenCalledWith({ label: 'Pocket', type: 'choice', choices: ['One', 'None'] })
})

it('refuses a choice with no options and a label already used (archived too)', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: '+ Add field' }))
  await user.type(screen.getByLabelText('Field name'), 'Pocket')
  await user.click(screen.getByRole('button', { name: 'Choice' }))
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(screen.getByText('Add at least one option')).toBeInTheDocument()
  await user.clear(screen.getByLabelText('Field name'))
  await user.type(screen.getByLabelText('Field name'), 'old NOTE')
  await user.click(screen.getByRole('button', { name: 'Text' }))
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(screen.getByText('Old note is already on Shirt')).toBeInTheDocument()
  expect(p.onAddField).not.toHaveBeenCalled()
})

it('edits a field: label and options change, type is locked', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: /^Edit Collar type/ }))
  expect(screen.getByLabelText('Field name')).toHaveValue('Collar type')
  expect(screen.queryByRole('button', { name: 'Number' })).not.toBeInTheDocument()
  expect(screen.getByText(/Type can't be changed/)).toBeInTheDocument()
  await user.type(screen.getByLabelText('New option'), 'Button-down{Enter}')
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(p.onUpdateField).toHaveBeenCalledWith('s-type', {
    label: 'Collar type',
    type: 'choice',
    choices: ['Chinese', 'Regular', 'Button-down'],
  })
})

it('keeps the form and what was typed when saving fails', async () => {
  const user = userEvent.setup()
  renderEditor(props({ onAddField: vi.fn(() => Promise.resolve({ ok: false as const, error: 'network' })) }))
  await user.click(screen.getByRole('button', { name: '+ Add field' }))
  await user.type(screen.getByLabelText('Field name'), 'Hip')
  await user.click(screen.getByRole('button', { name: 'Save field' }))
  expect(await screen.findByText('Not saved. Check internet and try again.')).toBeInTheDocument()
  expect(screen.getByLabelText('Field name')).toHaveValue('Hip')
})

it('archives a field after confirming, and restores an archived one', async () => {
  const user = userEvent.setup()
  const p = props()
  renderEditor(p)
  await user.click(screen.getByRole('button', { name: 'Archive Stomach' }))
  const sheet = await screen.findByRole('dialog', { name: 'Archive Stomach?' })
  expect(within(sheet).getByText(/Saved measurements keep it/)).toBeInTheDocument()
  await user.click(within(sheet).getByRole('button', { name: 'Archive' }))
  expect(p.onArchiveField).toHaveBeenCalledWith('s-sto')

  await user.click(screen.getByRole('button', { name: 'Show archived (1)' }))
  await user.click(screen.getByRole('button', { name: 'Restore Old note' }))
  expect(p.onRestoreField).toHaveBeenCalledWith('s-old')
})
