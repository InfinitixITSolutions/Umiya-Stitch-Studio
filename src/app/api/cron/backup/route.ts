import { connection } from 'next/server'
import { createAdminClient } from '@/server/admin'
import { exportAll } from '@/server/backup/export'
import { deleteFile, listBackupNames, uploadToDrive } from '@/server/backup/drive'
import { handleBackupRequest, type BackupDeps } from '@/server/backup/run'

/** Reading every table and uploading two files can take a while. */
export const maxDuration = 60

const deps: BackupDeps = {
  exportAll: () => exportAll(createAdminClient()),
  upload: uploadToDrive,
  list: listBackupNames,
  deleteFile,
  record: async (run) => {
    const { error } = await createAdminClient().from('backup_runs').insert(run)
    if (error) throw new Error(`Could not record the backup run: ${error.message}`)
  },
}

/** The weekly backup, called by Vercel Cron (see vercel.json) with the CRON_SECRET. */
export async function GET(request: Request) {
  // Always run on request, never at build time.
  await connection()
  return handleBackupRequest(request, deps)
}
