// @vitest-environment node
import { handleExcelDownload, type ExcelDownloadDeps } from '@/server/backup/download'
import { XLSX_MIME } from '@/server/backup/run'

function stubs(over: Partial<ExcelDownloadDeps> = {}) {
  return {
    signedIn: vi.fn(async () => true),
    exportAll: vi.fn(async () => ({ xlsx: Buffer.from('xlsx-bytes') })),
    today: () => '2026-12-23',
    ...over,
  } satisfies ExcelDownloadDeps
}

afterEach(() => vi.restoreAllMocks())

it('refuses a visitor who is not logged in, and reads nothing', async () => {
  const deps = stubs({ signedIn: vi.fn(async () => false) })
  const response = await handleExcelDownload(deps)

  expect(response.status).toBe(401)
  expect(await response.json()).toEqual({ error: 'signed_out' })
  expect(deps.exportAll).not.toHaveBeenCalled()
})

it('sends the workbook as a download named with the shop date, and never lets it be cached', async () => {
  const deps = stubs()
  const response = await handleExcelDownload(deps)

  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toBe(XLSX_MIME)
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="umiya-data-2026-12-23.xlsx"')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(Buffer.from(await response.arrayBuffer()).toString()).toBe('xlsx-bytes')
})

it('says it could not be made, without the reason, when reading the data fails', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const deps = stubs({
    exportAll: vi.fn(async () => {
      throw new Error('connection to db-host-secret refused')
    }),
  })
  const response = await handleExcelDownload(deps)

  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: 'export_failed' })
  // The reason goes to the server log only.
  expect(error).toHaveBeenCalledWith('Excel download failed:', 'connection to db-host-secret refused')
})
