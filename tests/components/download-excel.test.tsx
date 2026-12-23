import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DownloadExcel } from '@/app/(app)/settings/download-excel'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const sheet = (disposition = 'attachment; filename="umiya-data-2026-12-23.xlsx"') =>
  new Response(new Blob(['xlsx-bytes']), { headers: { 'Content-Type': XLSX_MIME, 'Content-Disposition': disposition } })

/** The anchors the button clicked to save the file. */
let saved: { download: string; href: string }[]

beforeEach(() => {
  vi.clearAllMocks()
  saved = []
  URL.createObjectURL = vi.fn(() => 'blob:umiya-sheet')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ download: this.download, href: this.href })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('fetches the spreadsheet and saves it under the name the server gave', async () => {
  const fetchMock = vi.fn(async () => sheet())
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  render(<DownloadExcel />)

  await user.click(screen.getByRole('button', { name: 'Download Excel' }))

  await waitFor(() => expect(saved).toEqual([{ download: 'umiya-data-2026-12-23.xlsx', href: 'blob:umiya-sheet' }]))
  expect(fetchMock).toHaveBeenCalledWith('/api/export')
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:umiya-sheet')
  expect(toast.success).toHaveBeenCalledWith('Excel downloaded')
  expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled()
})

it('shows that it is working, and does not start a second download meanwhile', async () => {
  let finish: (response: Response) => void = () => {}
  const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)))
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  render(<DownloadExcel />)

  await user.click(screen.getByRole('button', { name: 'Download Excel' }))
  const busy = await screen.findByRole('button', { name: 'Preparing…' })
  expect(busy).toBeDisabled()
  await user.click(busy)
  expect(fetchMock).toHaveBeenCalledTimes(1)

  finish(sheet())
  await waitFor(() => expect(saved).toHaveLength(1))
})

it('says so when the session ended, and saves nothing', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'signed_out' }, { status: 401 })))
  const user = userEvent.setup()
  render(<DownloadExcel />)

  await user.click(screen.getByRole('button', { name: 'Download Excel' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('You were logged out. Log in again, then download.'))
  expect(saved).toEqual([])
})

it.each([
  ['the server could not make it', () => Response.json({ error: 'export_failed' }, { status: 500 })],
  ['there is no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
])('says it could not be made when %s, and saves nothing', async (_name, respond) => {
  vi.stubGlobal('fetch', vi.fn(async () => respond()))
  const user = userEvent.setup()
  render(<DownloadExcel />)

  await user.click(screen.getByRole('button', { name: 'Download Excel' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Could not make the spreadsheet. Check internet and try again.'))
  expect(saved).toEqual([])
  expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled()
})

it('falls back to a plain name when the server sends none', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => sheet('attachment')))
  const user = userEvent.setup()
  render(<DownloadExcel />)

  await user.click(screen.getByRole('button', { name: 'Download Excel' }))

  await waitFor(() => expect(saved[0]?.download).toBe('umiya-data.xlsx'))
})
