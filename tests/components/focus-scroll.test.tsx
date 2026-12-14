import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FocusScroll } from '@/components/focus-scroll'

const scrollIntoView = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => vi.useRealTimers())

function page() {
  render(
    <>
      <FocusScroll />
      <label>
        Chest <input />
      </label>
      <label>
        Notes <textarea />
      </label>
      <label>
        Paid <input type="checkbox" />
      </label>
      <button>Save</button>
    </>,
  )
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

const settle = () => act(() => vi.advanceTimersByTimeAsync(400))

it('scrolls a field to the middle of the screen once the keyboard has had time to open', async () => {
  const user = page()
  await user.click(screen.getByLabelText('Chest'))
  expect(scrollIntoView).not.toHaveBeenCalled()

  await settle()
  expect(scrollIntoView).toHaveBeenCalledTimes(1)
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' })
  expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByLabelText('Chest'))
})

it('scrolls a text area too, and follows the focus from field to field', async () => {
  const user = page()
  await user.click(screen.getByLabelText('Chest'))
  await user.tab()
  await settle()
  // Only the field that has the focus when the wait ends is scrolled to.
  expect(scrollIntoView).toHaveBeenCalledTimes(1)
  expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByLabelText('Notes'))
})

it('leaves buttons and checkboxes alone', async () => {
  const user = page()
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(scrollIntoView).not.toHaveBeenCalled()
})

it('does not scroll to a field the focus has already left', async () => {
  const user = page()
  await user.click(screen.getByLabelText('Chest'))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await settle()
  expect(scrollIntoView).not.toHaveBeenCalled()
})
