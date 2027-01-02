import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BackupLine } from '@/app/(app)/settings/backup-line'
import { GarmentList } from '@/app/(app)/settings/garment-list'
import { FieldList } from '@/app/(app)/settings/garments/[garmentId]/field-list'
import { SlipStart } from '@/app/(app)/settings/slip-start'
import { TailorList } from '@/app/(app)/settings/tailor-list'
import { OrderFlowPicker } from '@/app/(app)/settings/order-flow-picker'
import { PricingSwitch } from '@/app/(app)/settings/pricing-switch'
import { SlipPaperPicker } from '@/app/(app)/settings/slip-paper-picker'
import { SlipToggles } from '@/app/(app)/settings/slip-toggles'
import type { SettingsField, SettingsGarment } from '@/server/settings'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const actions = vi.hoisted(() => ({
  saveShopAction: vi.fn(),
  setSlipStartAction: vi.fn(),
  addGarmentAction: vi.fn(),
  renameGarmentAction: vi.fn(),
  archiveGarmentAction: vi.fn(),
  restoreGarmentAction: vi.fn(),
  reorderGarmentsAction: vi.fn(),
  addFieldAction: vi.fn(),
  updateFieldAction: vi.fn(),
  archiveFieldAction: vi.fn(),
  restoreFieldAction: vi.fn(),
  reorderFieldsAction: vi.fn(),
  setToggleAction: vi.fn(),
  setPricingModeAction: vi.fn(),
  setOrderFlowAction: vi.fn(),
  setSlipPaperAction: vi.fn(),
  setSlipTextSizeAction: vi.fn(),
  addTailorAction: vi.fn(),
  renameTailorAction: vi.fn(),
  deleteTailorAction: vi.fn(),
}))
vi.mock('@/app/(app)/settings/actions', () => actions)

const GARMENT = 'f0000000-0000-4000-8000-000000000001'
const SHIRT = 'f0000000-0000-4000-8000-000000000011'
const PANT = 'f0000000-0000-4000-8000-000000000012'
const BLAZER = 'f0000000-0000-4000-8000-000000000013'
const CHEST = 'f0000000-0000-4000-8000-000000000021'
const saved = { ok: true, data: null } as const

/**
 * An action that is still running: what the screen shows while saving. Each test ends it:
 * React waits for every running action before it drops what a move showed, so one left
 * running would keep later tests' failed moves on screen.
 */
const running: (() => void)[] = []
const stillSaving = () => new Promise((resolve) => running.push(() => resolve(saved)))

beforeEach(() => vi.clearAllMocks())
afterEach(async () => {
  for (const finish of running.splice(0)) finish()
  await new Promise((resolve) => setTimeout(resolve, 0))
})

function field(over: Partial<SettingsField> = {}): SettingsField {
  return { id: CHEST, label: 'Chest', type: 'number', choices: [], archived: false, inUse: false, ...over }
}

describe('Add field', () => {
  async function openSheet() {
    const user = userEvent.setup()
    render(<FieldList garmentId={GARMENT} fields={[]} />)
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add field' })
    return { user, sheet }
  }

  it('starts as a Number field and saves it', async () => {
    actions.addFieldAction.mockResolvedValue({ ok: true, data: { fieldId: CHEST } })
    const { user, sheet } = await openSheet()
    expect(within(sheet).getByRole('button', { name: 'Number' })).toHaveAttribute('aria-pressed', 'true')

    await user.type(within(sheet).getByRole('textbox', { name: 'Label' }), '  Chest ')
    await user.click(within(sheet).getByRole('button', { name: 'Save field' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Chest added'))
    expect(actions.addFieldAction).toHaveBeenCalledWith(GARMENT, { label: 'Chest', type: 'number', choices: [] })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('asks for the options of a Choice field', async () => {
    const { user, sheet } = await openSheet()
    await user.type(within(sheet).getByRole('textbox', { name: 'Label' }), 'Collar')
    await user.click(within(sheet).getByRole('button', { name: 'Choice' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save field' }))

    expect(within(sheet).getByText('Add at least one option')).toBeInTheDocument()
    expect(actions.addFieldAction).not.toHaveBeenCalled()
  })

  it('takes the options of a Choice field as chips, and counts one typed but not added', async () => {
    actions.addFieldAction.mockResolvedValue({ ok: true, data: { fieldId: CHEST } })
    const { user, sheet } = await openSheet()
    await user.type(within(sheet).getByRole('textbox', { name: 'Label' }), 'Collar')
    await user.click(within(sheet).getByRole('button', { name: 'Choice' }))

    const option = within(sheet).getByRole('textbox', { name: 'New option' })
    await user.type(option, 'Chinese{Enter}')
    await user.type(option, 'Round')
    await user.click(within(sheet).getByRole('button', { name: 'Add option' }))
    await user.type(option, 'chinese{Enter}')
    expect(within(sheet).getByText('This option is already in the list')).toBeInTheDocument()

    await user.click(within(sheet).getByRole('button', { name: 'Remove Round' }))
    await user.clear(option)
    await user.type(option, 'Band')
    await user.click(within(sheet).getByRole('button', { name: 'Save field' }))

    await waitFor(() =>
      expect(actions.addFieldAction).toHaveBeenCalledWith(GARMENT, { label: 'Collar', type: 'choice', choices: ['Chinese', 'Band'] }),
    )
  })

  it('asks for the label', async () => {
    const { user, sheet } = await openSheet()
    await user.click(within(sheet).getByRole('button', { name: 'Save field' }))

    expect(within(sheet).getByText('Enter the label')).toBeInTheDocument()
    expect(within(sheet).getByRole('textbox', { name: 'Label' })).toHaveAttribute('aria-invalid', 'true')
    expect(actions.addFieldAction).not.toHaveBeenCalled()
  })
})

describe('Edit field', () => {
  async function openSheet(over: Partial<SettingsField> = {}) {
    const user = userEvent.setup()
    render(<FieldList garmentId={GARMENT} fields={[field(over)]} />)
    await user.click(screen.getByRole('button', { name: /^Chest/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit field' })
    return { user, sheet }
  }

  it('keeps the type of a field that saved measurements use', async () => {
    const { sheet } = await openSheet({ inUse: true })

    expect(within(sheet).getByRole('button', { name: 'Text' })).toBeDisabled()
    expect(within(sheet).getByRole('button', { name: 'Choice' })).toBeDisabled()
    expect(within(sheet).getByText('Saved measurements use this field, so its type stays.')).toBeInTheDocument()
  })

  it('shows what the server said next to the label, and stays open', async () => {
    actions.updateFieldAction.mockResolvedValue({
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: { label: 'This garment already has a field with this label' },
    })
    const { user, sheet } = await openSheet()
    const label = within(sheet).getByRole('textbox', { name: 'Label' })
    await user.clear(label)
    await user.type(label, 'Length')
    await user.click(within(sheet).getByRole('button', { name: 'Save field' }))

    expect(await within(sheet).findByText('This garment already has a field with this label')).toBeInTheDocument()
    expect(actions.updateFieldAction).toHaveBeenCalledWith(CHEST, { label: 'Length', type: 'number', choices: [] })
    expect(screen.getByRole('dialog', { name: 'Edit field' })).toBeInTheDocument()
  })

  it('archives the field, with Undo', async () => {
    actions.archiveFieldAction.mockResolvedValue(saved)
    actions.restoreFieldAction.mockResolvedValue(saved)
    const { user, sheet } = await openSheet()
    await user.click(within(sheet).getByRole('button', { name: 'Archive field' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Chest archived', expect.anything()))
    expect(actions.archiveFieldAction).toHaveBeenCalledWith(CHEST)
    const { action } = toast.success.mock.calls[0][1] as { action: { label: string; onClick: () => void } }
    expect(action.label).toBe('Undo')
    action.onClick()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Chest restored'))
    expect(actions.restoreFieldAction).toHaveBeenCalledWith(CHEST)
  })
})

describe('Garments', () => {
  const garments: SettingsGarment[] = [
    { id: SHIRT, name: 'Shirt', archived: false, fieldCount: 12 },
    { id: PANT, name: 'Pant', archived: false, fieldCount: 1 },
    { id: BLAZER, name: 'Blazer', archived: false, fieldCount: 0 },
    { id: GARMENT, name: 'Dhoti', archived: true, fieldCount: 2 },
  ]
  const names = () =>
    within(screen.getAllByRole('list')[0])
      .getAllByRole('link')
      .map((link) => link.querySelector('p')?.textContent)

  it('lists the garments in use with their fields, and archived ones apart', () => {
    render(<GarmentList garments={garments} />)

    expect(names()).toEqual(['Shirt', 'Pant', 'Blazer'])
    expect(screen.getByRole('link', { name: /^Pant/ })).toHaveTextContent('1 field')
    expect(screen.getByRole('link', { name: /^Blazer/ })).toHaveTextContent('No fields')
    expect(screen.getByRole('link', { name: /^Shirt/ })).toHaveAttribute('href', `/settings/garments/${SHIRT}`)
    expect(screen.getByRole('button', { name: 'Move Shirt up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Blazer down' })).toBeDisabled()
    expect(screen.queryByRole('link', { name: /^Dhoti/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore Dhoti' })).toBeInTheDocument()
  })

  it('moves a garment at once, and saves quick moves one after another', async () => {
    let finishFirst: (result: unknown) => void = () => {}
    actions.reorderGarmentsAction
      .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
      .mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<GarmentList garments={garments} />)

    await user.click(screen.getByRole('button', { name: 'Move Shirt down' }))
    expect(names()).toEqual(['Pant', 'Shirt', 'Blazer'])
    await user.click(screen.getByRole('button', { name: 'Move Shirt down' }))
    expect(names()).toEqual(['Pant', 'Blazer', 'Shirt'])

    // The second order is sent only once the first is saved, so the last tap wins.
    expect(actions.reorderGarmentsAction).toHaveBeenCalledTimes(1)
    expect(actions.reorderGarmentsAction).toHaveBeenCalledWith([PANT, SHIRT, BLAZER])
    finishFirst(saved)
    await waitFor(() => expect(actions.reorderGarmentsAction).toHaveBeenCalledTimes(2))
    expect(actions.reorderGarmentsAction).toHaveBeenLastCalledWith([PANT, BLAZER, SHIRT])
  })

  it('goes back to the saved order when a move is not saved', async () => {
    actions.reorderGarmentsAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<GarmentList garments={garments} />)

    await user.click(screen.getByRole('button', { name: 'Move Blazer up' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(names()).toEqual(['Shirt', 'Pant', 'Blazer']))
  })

  it('adds a garment and opens it', async () => {
    actions.addGarmentAction.mockResolvedValue({ ok: true, data: { garmentId: GARMENT } })
    const user = userEvent.setup()
    render(<GarmentList garments={garments} />)
    await user.click(screen.getByRole('button', { name: 'Add garment' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add garment' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'Sherwani')
    await user.click(within(sheet).getByRole('button', { name: 'Save garment' }))

    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/settings/garments/${GARMENT}`))
    expect(actions.addGarmentAction).toHaveBeenCalledWith('Sherwani')
  })

  it('says when the name is taken', async () => {
    actions.addGarmentAction.mockResolvedValue({
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: { name: 'There is already a garment with this name' },
    })
    const user = userEvent.setup()
    render(<GarmentList garments={garments} />)
    await user.click(screen.getByRole('button', { name: 'Add garment' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add garment' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'shirt')
    await user.click(within(sheet).getByRole('button', { name: 'Save garment' }))

    expect(await within(sheet).findByText('There is already a garment with this name')).toBeInTheDocument()
    expect(router.push).not.toHaveBeenCalled()
  })
})

describe('Tailors', () => {
  const RAFIQ = 'f0000000-0000-4000-8000-0000000000a1'
  const SALIM = 'f0000000-0000-4000-8000-0000000000a2'
  const tailors = [
    { id: RAFIQ, name: 'Rafiq' },
    { id: SALIM, name: 'Salim' },
  ]

  it('lists the tailors, and says when there are none', () => {
    const { unmount } = render(<TailorList tailors={tailors} />)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Rafiq'),
      expect.stringContaining('Salim'),
    ])
    unmount()

    render(<TailorList tailors={[]} />)
    expect(screen.getByText('No tailors yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add tailor' })).toBeInTheDocument()
  })

  it('adds a tailor', async () => {
    actions.addTailorAction.mockResolvedValue(saved)
    const user = userEvent.setup()
    render(<TailorList tailors={tailors} />)
    await user.click(screen.getByRole('button', { name: 'Add tailor' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add tailor' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), '  Imran ')
    await user.click(within(sheet).getByRole('button', { name: 'Save tailor' }))

    await waitFor(() => expect(actions.addTailorAction).toHaveBeenCalledWith('  Imran '))
    expect(toast.success).toHaveBeenCalledWith('Imran added')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('says when the name is taken, and stays open', async () => {
    actions.addTailorAction.mockResolvedValue({
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: { name: 'There is already a tailor with this name' },
    })
    const user = userEvent.setup()
    render(<TailorList tailors={tailors} />)
    await user.click(screen.getByRole('button', { name: 'Add tailor' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add tailor' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'rafiq')
    await user.click(within(sheet).getByRole('button', { name: 'Save tailor' }))

    expect(await within(sheet).findByText('There is already a tailor with this name')).toBeInTheDocument()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('renames a tailor, starting from the name it has', async () => {
    actions.renameTailorAction.mockResolvedValue(saved)
    const user = userEvent.setup()
    render(<TailorList tailors={tailors} />)
    await user.click(screen.getByRole('button', { name: 'Rename Salim' }))
    const sheet = await screen.findByRole('dialog', { name: 'Rename tailor' })
    const name = within(sheet).getByRole('textbox', { name: 'Name' })
    expect(name).toHaveValue('Salim')
    await user.clear(name)
    await user.type(name, 'Salim Bhai')
    await user.click(within(sheet).getByRole('button', { name: 'Save name' }))

    await waitFor(() => expect(actions.renameTailorAction).toHaveBeenCalledWith(SALIM, 'Salim Bhai'))
    expect(toast.success).toHaveBeenCalledWith('Renamed to Salim Bhai')
  })

  it('deletes a tailor only after asking, and says past orders keep the name', async () => {
    actions.deleteTailorAction.mockResolvedValue(saved)
    const user = userEvent.setup()
    render(<TailorList tailors={tailors} />)
    await user.click(screen.getByRole('button', { name: 'Delete Rafiq' }))
    const sheet = await screen.findByRole('dialog', { name: 'Delete Rafiq?' })
    expect(sheet).toHaveTextContent('Orders already given to Rafiq keep the name')
    expect(actions.deleteTailorAction).not.toHaveBeenCalled()
    await user.click(within(sheet).getByRole('button', { name: 'Keep tailor' }))
    expect(actions.deleteTailorAction).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete Rafiq' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Delete Rafiq?' })).getByRole('button', { name: 'Delete tailor' }))

    await waitFor(() => expect(actions.deleteTailorAction).toHaveBeenCalledWith(RAFIQ))
    expect(toast.success).toHaveBeenCalledWith('Rafiq deleted')
  })

  it('keeps the tailor and says so when deleting does not work', async () => {
    actions.deleteTailorAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<TailorList tailors={tailors} />)
    await user.click(screen.getByRole('button', { name: 'Delete Salim' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Delete Salim?' })).getByRole('button', { name: 'Delete tailor' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    expect(toast.success).not.toHaveBeenCalled()
  })
})

describe('Slip numbers', () => {
  async function openSheet() {
    const user = userEvent.setup()
    render(<SlipStart nextSlipNo={1801} />)
    expect(screen.getByText('Next slip: #1801')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change' }))
    const sheet = await screen.findByRole('dialog', { name: 'Next slip number' })
    const input = within(sheet).getByRole('textbox', { name: 'Next slip number' })
    expect(input).toHaveValue('1801')
    await user.clear(input)
    return { user, sheet, input }
  }

  it('says when the number is not higher than the last slip', async () => {
    actions.setSlipStartAction.mockResolvedValue({
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: { next: 'Must be higher than the last slip #1800' },
    })
    const { user, sheet, input } = await openSheet()
    await user.type(input, '1')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await within(sheet).findByText('Must be higher than the last slip #1800')).toBeInTheDocument()
    expect(actions.setSlipStartAction).toHaveBeenCalledWith(1)
  })

  it('takes digits only', async () => {
    const { user, sheet, input } = await openSheet()
    await user.type(input, '18a')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await within(sheet).findByText('Enter a slip number')).toBeInTheDocument()
    expect(actions.setSlipStartAction).not.toHaveBeenCalled()
  })

  it('saves a new start', async () => {
    actions.setSlipStartAction.mockResolvedValue(saved)
    const { user, sheet, input } = await openSheet()
    await user.type(input, '2000')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('The next slip is #2000'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('Slip print & share', () => {
  it('turns a switch on at once and saves it', async () => {
    actions.setToggleAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<SlipToggles printEnabled={false} shareEnabled />)
    expect(screen.getByRole('switch', { name: 'Share slip' })).toBeChecked()

    await user.click(screen.getByRole('switch', { name: 'Print slip' }))

    expect(screen.getByRole('switch', { name: 'Print slip' })).toBeChecked()
    expect(actions.setToggleAction).toHaveBeenCalledWith('print_enabled', true)
  })

  it('goes back when it was not saved', async () => {
    actions.setToggleAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<SlipToggles printEnabled={false} shareEnabled={false} />)

    await user.click(screen.getByRole('switch', { name: 'Share slip' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Share slip' })).not.toBeChecked())
  })
})

describe('Slip paper', () => {
  const group = (name: string) => screen.getByRole('group', { name })
  const pressed = (name: string) =>
    within(group(name)).getAllByRole('button', { pressed: true }).map((button) => button.textContent)

  it('asks for the text size only for a roll, since A5 has one size', () => {
    render(<SlipPaperPicker paper="a5" textSize="large" />)
    expect(pressed('Paper')).toEqual(['A5'])
    expect(screen.queryByRole('group', { name: 'Text size' })).not.toBeInTheDocument()
  })

  it('picks the roll at once, and then asks for the text size', async () => {
    actions.setSlipPaperAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<SlipPaperPicker paper="a5" textSize="large" />)

    await user.click(screen.getByRole('button', { name: '80 mm' }))
    expect(actions.setSlipPaperAction).toHaveBeenCalledWith('80mm')
    expect(pressed('Paper')).toEqual(['80 mm'])
    expect(pressed('Text size')).toEqual(['Large'])
  })

  it('picks the text size at once and saves it', async () => {
    actions.setSlipTextSizeAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<SlipPaperPicker paper="80mm" textSize="large" />)

    await user.click(screen.getByRole('button', { name: 'Extra large' }))

    expect(actions.setSlipTextSizeAction).toHaveBeenCalledWith('xlarge')
    expect(pressed('Text size')).toEqual(['Extra large'])
  })

  it('goes back when the choice was not saved', async () => {
    actions.setSlipTextSizeAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<SlipPaperPicker paper="80mm" textSize="large" />)

    await user.click(screen.getByRole('button', { name: 'Normal' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(pressed('Text size')).toEqual(['Large']))
  })
})

describe('Pricing', () => {
  it('turns on one total per order at once and saves it', async () => {
    actions.setPricingModeAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<PricingSwitch pricing="item" />)
    expect(screen.getByRole('switch', { name: 'One total per order' })).not.toBeChecked()

    await user.click(screen.getByRole('switch', { name: 'One total per order' }))

    expect(screen.getByRole('switch', { name: 'One total per order' })).toBeChecked()
    expect(actions.setPricingModeAction).toHaveBeenCalledWith('total')
  })

  it('goes back to pricing each item when that was not saved', async () => {
    actions.setPricingModeAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<PricingSwitch pricing="total" />)
    expect(screen.getByRole('switch', { name: 'One total per order' })).toBeChecked()

    await user.click(screen.getByRole('switch', { name: 'One total per order' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'One total per order' })).toBeChecked())
  })
})

describe('Order flow', () => {
  const pressed = () =>
    within(screen.getByRole('group', { name: 'Order flow' })).getAllByRole('button', { pressed: true }).map((button) => button.textContent)

  it('switches to Simple at once and saves it', async () => {
    actions.setOrderFlowAction.mockImplementation(stillSaving)
    const user = userEvent.setup()
    render(<OrderFlowPicker flow="detailed" />)
    expect(pressed()).toEqual(['Detailed'])

    await user.click(screen.getByRole('button', { name: 'Simple' }))

    expect(pressed()).toEqual(['Simple'])
    expect(actions.setOrderFlowAction).toHaveBeenCalledWith('simple')
  })

  it('goes back when it was not saved', async () => {
    actions.setOrderFlowAction.mockResolvedValue({ ok: false, error: 'Not saved. Check internet and try again.' })
    const user = userEvent.setup()
    render(<OrderFlowPicker flow="detailed" />)

    await user.click(screen.getByRole('button', { name: 'Simple' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved. Check internet and try again.'))
    await waitFor(() => expect(pressed()).toEqual(['Detailed']))
  })
})

describe('Backup', () => {
  const now = new Date('2026-12-03T00:00:00Z')
  const run = (ran_at: string, ok: boolean, excelSaved = true) => ({ ran_at, ok, excelSaved })

  it('is green after a recent backup', () => {
    render(<BackupLine last={run('2026-12-01T00:00:00Z', true)} lastGood={run('2026-12-01T00:00:00Z', true)} now={now} />)
    expect(screen.getByText('Last backup: Tue, 1 Dec')).toHaveClass('text-green-700')
    expect(screen.queryByText(/Excel/)).not.toBeInTheDocument()
  })

  it('stays green when only the Excel was not saved, and says so', () => {
    const last = run('2026-12-01T00:00:00Z', true, false)
    render(<BackupLine last={last} lastGood={last} now={now} />)
    expect(screen.getByText('Last backup: Tue, 1 Dec')).toHaveClass('text-green-700')
    expect(screen.getByText('The data is safe in Google Drive, but the Excel was not saved. Tell Infinitix.')).toBeInTheDocument()
  })

  it('is red when the last backup is over 8 days old', () => {
    render(<BackupLine last={run('2026-11-20T00:00:00Z', true)} lastGood={run('2026-11-20T00:00:00Z', true)} now={now} />)
    expect(screen.getByText('Last backup: Fri, 20 Nov')).toHaveClass('text-destructive')
    expect(screen.getByText(/has not run for over a week/)).toBeInTheDocument()
  })

  it('is red when the last backup failed, and says when one last worked', () => {
    render(<BackupLine last={run('2026-12-02T00:00:00Z', false)} lastGood={run('2026-11-25T00:00:00Z', true)} now={now} />)
    expect(screen.getByText('The backup on Wed, 2 Dec failed')).toHaveClass('text-destructive')
    expect(screen.getByText(/Last good backup: Wed, 25 Nov\./)).toBeInTheDocument()
  })

  it('is red before the first backup', () => {
    render(<BackupLine last={null} lastGood={null} now={now} />)
    expect(screen.getByText('No backup yet')).toHaveClass('text-destructive')
  })
})
