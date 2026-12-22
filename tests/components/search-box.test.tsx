import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchBox } from '@/components/search-box'
import { todayIso } from '@/lib/dates'
import type { SearchRow } from '@/lib/search'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const thisYear = todayIso().slice(0, 4)

function row(over: Partial<SearchRow> = {}): SearchRow {
  return {
    person_id: 'p1',
    account_id: 'a1',
    name: 'Maitray Upadhyay',
    mobile: '9825012345',
    alt_mobile: null,
    customer_no: 12,
    last_slip_no: 1744,
    last_order_date: `${thisYear}-11-12`,
    ...over,
  }
}

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

/** A fetch stand-in that behaves like the real one: an aborted request rejects. */
function stubFetch(respond: (url: string) => unknown | null) {
  const signals: AbortSignal[] = []
  const fetchMock = vi.fn(
    (url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal
        if (signal) signals.push(signal)
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        const body = respond(url)
        if (body !== null) resolve(json(body))
      }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, signals }
}

afterEach(() => {
  vi.unstubAllGlobals()
  push.mockReset()
})

it('debounces and shows rows', async () => {
  const { fetchMock } = stubFetch(() => ({ results: [row()] }))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'mai')

  expect(await screen.findByText('Maitray Upadhyay')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/search?q=mai')
  expect(screen.getByText('98250 12345 · #12')).toBeInTheDocument()
  expect(screen.getByText('Last: #1744 · 12 Nov')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Maitray Upadhyay/ })).toHaveAttribute('href', '/customers/a1?person=p1')
})

it('lists customers with the same name apart, each with its own mobile and links', async () => {
  stubFetch(() => ({
    results: [
      row({ person_id: 'p1', account_id: 'a1', mobile: '9825012345', customer_no: 12 }),
      row({ person_id: 'p2', account_id: 'a2', mobile: '9898034334', customer_no: 31 }),
    ],
  }))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'mai')

  const links = await screen.findAllByRole('link', { name: /Maitray Upadhyay/ })
  expect(links).toHaveLength(2)
  expect(links[0]).toHaveTextContent('98250 12345 · #12')
  expect(links[0]).toHaveAttribute('href', '/customers/a1?person=p1')
  expect(links[1]).toHaveTextContent('98980 34334 · #31')
  expect(links[1]).toHaveAttribute('href', '/customers/a2?person=p2')
})

it('cancels the previous request when typing on', async () => {
  // The first request never answers; only the one for "mai" does.
  const { fetchMock, signals } = stubFetch((url) => (url.endsWith('q=mai') ? { results: [row()] } : null))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'ma')
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  await user.type(screen.getByRole('searchbox'), 'i')

  expect(await screen.findByText('Maitray Upadhyay')).toBeInTheDocument()
  expect(signals[0].aborted).toBe(true)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('offers to add a new customer for an unknown 10-digit mobile', async () => {
  stubFetch(() => ({ results: [] }))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), '+91 98250 12345')

  const add = await screen.findByRole('link', { name: 'Add new customer with 98250 12345' })
  expect(add).toHaveAttribute('href', '/customers/new?mobile=9825012345')
})

it('offers to add a customer when no name matches', async () => {
  stubFetch(() => ({ results: [] }))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'Zubin')

  expect(await screen.findByText("No customer named 'Zubin'.")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Add new' })).toHaveAttribute('href', '/customers/new?name=Zubin')
})

it('says so when the search fails', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'mai')

  expect(await screen.findByText('Could not search. Check internet and try again.')).toBeInTheDocument()
})

it('opens the first row on Enter', async () => {
  stubFetch(() => ({ results: [row(), row({ person_id: 'p2', name: 'Maitri Shah' })] }))
  const user = userEvent.setup()
  render(<SearchBox />)

  await user.type(screen.getByRole('searchbox'), 'mai')
  await screen.findByText('Maitri Shah')
  await user.keyboard('{Enter}')

  expect(push).toHaveBeenCalledWith('/customers/a1?person=p1')
})
