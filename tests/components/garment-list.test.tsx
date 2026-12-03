import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster, toast } from 'sonner'
import { GarmentList, type GarmentListProps } from '@/components/settings/garment-list'

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })

const props = (over: Partial<GarmentListProps> = {}): GarmentListProps => ({
  garments: [
    { id: 'g-shirt', name: 'Shirt', fieldCount: 8, archived: false },
    { id: 'g-pant', name: 'Pant', fieldCount: 7, archived: false },
    { id: 'g-koti', name: 'Koti', fieldCount: 1, archived: false },
    { id: 'g-sherwani', name: 'Sherwani', fieldCount: 3, archived: true },
  ],
  onReorder: vi.fn(() => ok(null)),
  onAdd: vi.fn(() => ok({ id: 'g-new' })),
  onArchive: vi.fn(() => ok(null)),
  onRestore: vi.fn(() => ok(null)),
  ...over,
})

const renderList = (p: GarmentListProps) =>
  render(
    <>
      <GarmentList {...p} />
      <Toaster />
    </>,
  )

afterEach(() => toast.dismiss())

it('lists active garments in order with field counts and links', () => {
  renderList(props())
  const rows = screen.getAllByRole('link', { name: /fields?$/ })
  expect(rows.map((r) => r.textContent)).toEqual(['Shirt8 fields', 'Pant7 fields', 'Koti1 field'])
  expect(rows[0]).toHaveAttribute('href', '/settings/garments/g-shirt')
  expect(screen.queryByText('Sherwani')).not.toBeInTheDocument()
})

it('first cannot move up, last cannot move down', () => {
  renderList(props())
  expect(screen.getByRole('button', { name: 'Move Shirt up' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Move Koti down' })).toBeDisabled()
})

it('moves a garment down', async () => {
  const user = userEvent.setup()
  const p = props()
  renderList(p)
  await user.click(screen.getByRole('button', { name: 'Move Shirt down' }))
  expect(p.onReorder).toHaveBeenCalledWith(['g-pant', 'g-shirt', 'g-koti'])
})

it('adds a garment', async () => {
  const user = userEvent.setup()
  const p = props()
  renderList(p)
  await user.click(screen.getByRole('button', { name: '+ Add garment' }))
  await user.type(screen.getByLabelText('Garment name'), 'Nehru jacket')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(p.onAdd).toHaveBeenCalledWith('Nehru jacket')
  expect(screen.queryByLabelText('Garment name')).not.toBeInTheDocument()
})

it('refuses an empty or duplicate name, archived included', async () => {
  const user = userEvent.setup()
  const p = props()
  renderList(p)
  await user.click(screen.getByRole('button', { name: '+ Add garment' }))
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(screen.getByText('Enter a name')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Garment name'), 'sherwani')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(screen.getByText('Sherwani already exists')).toBeInTheDocument()
  expect(p.onAdd).not.toHaveBeenCalled()
})

it('keeps the typed name when adding fails', async () => {
  const user = userEvent.setup()
  renderList(props({ onAdd: vi.fn(() => Promise.resolve({ ok: false as const, error: 'network' })) }))
  await user.click(screen.getByRole('button', { name: '+ Add garment' }))
  await user.type(screen.getByLabelText('Garment name'), 'Achkan')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('Not saved. Check internet and try again.')).toBeInTheDocument()
  expect(screen.getByLabelText('Garment name')).toHaveValue('Achkan')
})

it('archives after confirming', async () => {
  const user = userEvent.setup()
  const p = props()
  renderList(p)
  await user.click(screen.getByRole('button', { name: 'Archive Koti' }))
  const sheet = await screen.findByRole('dialog', { name: 'Archive Koti?' })
  expect(within(sheet).getByText(/Old orders keep it/)).toBeInTheDocument()
  await user.click(within(sheet).getByRole('button', { name: 'Archive' }))
  expect(p.onArchive).toHaveBeenCalledWith('g-koti')
})

it('shows archived garments and restores one', async () => {
  const user = userEvent.setup()
  const p = props()
  renderList(p)
  await user.click(screen.getByRole('button', { name: 'Show archived (1)' }))
  expect(screen.getByText('Sherwani')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Restore Sherwani' }))
  expect(p.onRestore).toHaveBeenCalledWith('g-sherwani')
})
