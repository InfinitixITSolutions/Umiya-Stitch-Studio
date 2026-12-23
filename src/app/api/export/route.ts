import { exportAll } from '@/server/backup/export'
import { handleExcelDownload } from '@/server/backup/download'
import { getDb, getUserId } from '@/server/db'

/** Reading every table and building the sheets can take a while. */
export const maxDuration = 60

export async function GET() {
  const db = await getDb()
  return handleExcelDownload({
    signedIn: async () => (await getUserId(db)) !== null,
    exportAll: () => exportAll(db),
  })
}
