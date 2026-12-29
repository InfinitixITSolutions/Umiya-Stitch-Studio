import { exportSheet } from '@/server/backup/export'
import { handleExcelDownload } from '@/server/backup/download'
import { getDb, getUserId } from '@/server/db'

/** Reading every order and building the sheet can take a while. */
export const maxDuration = 60

export async function GET() {
  const db = await getDb()
  return handleExcelDownload({
    signedIn: async () => (await getUserId(db)) !== null,
    exportSheet: () => exportSheet(db),
  })
}
