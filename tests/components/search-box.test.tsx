import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchBox } from '@/components/search-box'
import type { SearchRow } from '@/lib/search'

const maitray: SearchRow = {
  person_id: 'p1',
  account_id: 'a1',
  name: 'Maitray Upadhyay',
  mobile: '8238266157',
  alt_mobile: null,
  customer_no: 12,
  last_slip_no: 1744,
  last_order_date: '2026-12-02',
}

const respond = (results: SearchRow[]) =>
  Promise.resolve(new Response(JSON.stringify({ results }), { headers: { 'content-type': 'application/json' } }))

afterEach(() => vi.unstubAllGlobals())

it('debounces and shows rows', async () => {
  const user = userEvent.setup()
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => respond([maitray]))
  vi.stubGlobal('fetch', fetchMock)
  render(<SearchBox />)
  await user.type(screen.getByPlaceholderText('Search mobile, name or slip no.'), 'mai')
  const row = await screen.findByRole('link', { name: /Maitray Upadhyay/ })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/search?q=mai')
  expect(row).toHaveAttribute('href', '/customers/a1?person=p1')
  expect(row).toHaveTextContent('82382 66157 · #12')
  expect(row).toHaveTextContent('Last: #1744 · Wed, 2 Dec')
})

it('cancels the previous request when typing on', async () => {
  const user = userEvent.setup()
  const signals: AbortSignal[] = []
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
    signals.push(init.signal!)
    return signals.length === 1 ? new Promise<Response>(() => {}) : respond([maitray])
  }))
  render(<SearchBox />)
  const box = screen.getByPlaceholderText('Search mobile, name or slip no.')
  await user.type(box, 'ma')
  await waitFor(() => expect(signals).toHaveLength(1))
  await user.type(box, 'i')
  await screen.findByRole('link', { name: /Maitray Upadhyay/ })
  expect(signals[0].aborted).toBe(true)
})

it('offers to add a new customer for an unknown 10-digit mobile', async () => {
  const user = userEvent.setup()
  vi.stubGlobal('fetch', vi.fn(() => respond([])))
  render(<SearchBox />)
  await user.type(screen.getByPlaceholderText('Search mobile, name or slip no.'), '+91 98250 12345')
  const add = await screen.findByRole('link', { name: 'Add new customer with 98250 12345' })
  expect(add).toHaveAttribute('href', '/customers/new?mobile=9825012345')
})

it('offers to add a new customer when no name matches', async () => {
  const user = userEvent.setup()
  vi.stubGlobal('fetch', vi.fn(() => respond([])))
  render(<SearchBox />)
  await user.type(screen.getByPlaceholderText('Search mobile, name or slip no.'), 'Zubin')
  expect(await screen.findByText("No customer named 'Zubin'.")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Add new' })).toHaveAttribute('href', '/customers/new?name=Zubin')
})

it('does not search for an empty box', async () => {
  const user = userEvent.setup()
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => respond([]))
  vi.stubGlobal('fetch', fetchMock)
  render(<SearchBox />)
  await user.type(screen.getByPlaceholderText('Search mobile, name or slip no.'), '   ')
  await new Promise((r) => setTimeout(r, 300))
  expect(fetchMock).not.toHaveBeenCalled()
})

it('clearing the box hides the previous results', async () => {
  const user = userEvent.setup()
  vi.stubGlobal('fetch', vi.fn(() => respond([maitray])))
  render(<SearchBox />)
  const box = screen.getByPlaceholderText('Search mobile, name or slip no.')
  await user.type(box, 'mai')
  await screen.findByRole('link', { name: /Maitray Upadhyay/ })
  await user.clear(box)
  expect(screen.queryByRole('link', { name: /Maitray Upadhyay/ })).not.toBeInTheDocument()
})
