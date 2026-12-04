import { shareSlip } from '@/lib/share-slip'

const picture = new Blob(['png'], { type: 'image/png' })
const toBlob = vi.fn(async () => picture)

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom has no object URLs.
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:slip'), configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
})
afterEach(() => vi.restoreAllMocks())

it('uses the share sheet when files can be shared', async () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {})
  const nav = { canShare: vi.fn(() => true), share } as unknown as Navigator
  const node = document.createElement('div')

  await expect(shareSlip(node, 1745, { toBlob, nav })).resolves.toBe('shared')

  expect(toBlob).toHaveBeenCalledWith(node)
  const files = share.mock.calls[0][0].files ?? []
  expect(files[0].name).toBe('slip-1745.png')
  expect(files[0].type).toBe('image/png')
})

it('downloads when sharing files is not supported', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

  await expect(shareSlip(document.createElement('div'), 1745, { toBlob, nav: {} as Navigator })).resolves.toBe('downloaded')

  const link = click.mock.contexts[0] as HTMLAnchorElement
  expect(link.download).toBe('slip-1745.png')
  expect(link.href).toBe('blob:slip')
  expect(link.isConnected).toBe(false)
})

it('downloads when the phone cannot share pictures', async () => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const share = vi.fn()
  const nav = { canShare: vi.fn(() => false), share } as unknown as Navigator

  await expect(shareSlip(document.createElement('div'), 1746, { toBlob, nav })).resolves.toBe('downloaded')
  expect(share).not.toHaveBeenCalled()
})

it('passes on a share the owner closed, so it is not reported as an error by mistake', async () => {
  const closed = new DOMException('Share canceled', 'AbortError')
  const nav = { canShare: () => true, share: vi.fn(async () => Promise.reject(closed)) } as unknown as Navigator

  await expect(shareSlip(document.createElement('div'), 1745, { toBlob, nav })).rejects.toBe(closed)
})
