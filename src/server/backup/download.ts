import 'server-only'
import { todayIso } from '@/lib/dates'
import { XLSX_MIME } from './run'

/** What a download needs, passed in so tests can stand in for the login and the database. */
export type ExcelDownloadDeps = {
  signedIn: () => Promise<boolean>
  /** The same spreadsheet the weekly Drive backup uploads: every table, one sheet each. */
  exportAll: () => Promise<{ xlsx: Buffer }>
  /** The shop's date, for the file name. */
  today?: () => string
}

/**
 * GET /api/export: the shop's data as a spreadsheet, for the owner to keep or look at. It holds every
 * customer and order, so it answers only to a logged-in session and is never cached.
 */
export async function handleExcelDownload(deps: ExcelDownloadDeps): Promise<Response> {
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!(await deps.signedIn())) return Response.json({ error: 'signed_out' }, { status: 401, headers })

  try {
    const { xlsx } = await deps.exportAll()
    return new Response(new Uint8Array(xlsx), {
      headers: {
        ...headers,
        'Content-Type': XLSX_MIME,
        'Content-Disposition': `attachment; filename="umiya-data-${(deps.today ?? todayIso)()}.xlsx"`,
      },
    })
  } catch (error) {
    console.error('Excel download failed:', error instanceof Error ? error.message : String(error))
    return Response.json({ error: 'export_failed' }, { status: 500, headers })
  }
}
