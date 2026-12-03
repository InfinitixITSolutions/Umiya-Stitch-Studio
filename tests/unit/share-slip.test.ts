import { shareSlip } from '@/lib/share-slip'

const node = {} as HTMLElement
const toBlob = async () => new Blob(['png'], { type: 'image/png' })

it('uses the share sheet when files can be shared', async () => {
  const share = vi.fn().mockResolvedValue(undefined)
  const nav = { canShare: () => true, share } as unknown as Navigator
  const download = vi.fn()
  expect(await shareSlip(node, 1745, { toBlob, nav, download })).toBe('shared')
  const files = share.mock.calls[0][0].files as File[]
  expect(files[0].name).toBe('slip-1745.png')
  expect(files[0].type).toBe('image/png')
  expect(download).not.toHaveBeenCalled()
})

it('downloads when sharing files is not supported', async () => {
  const download = vi.fn()
  const nav = {} as Navigator
  expect(await shareSlip(node, 1745, { toBlob, nav, download })).toBe('downloaded')
  expect(download).toHaveBeenCalledWith(expect.any(Blob), 'slip-1745.png')
})

it('does nothing more when the owner closes the share sheet', async () => {
  const share = vi.fn().mockRejectedValue(new DOMException('Share canceled', 'AbortError'))
  const nav = { canShare: () => true, share } as unknown as Navigator
  const download = vi.fn()
  expect(await shareSlip(node, 1745, { toBlob, nav, download })).toBe('cancelled')
  expect(download).not.toHaveBeenCalled()
})
