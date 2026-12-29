import { connection } from 'next/server'
import { createServiceDb } from '@/server/db'
import { exportJson, exportSheet } from '@/server/backup/export'
import { deleteFile, listBackupNames, uploadToDrive } from '@/server/backup/drive'
import { handleBackupRequest, type BackupDeps } from '@/server/backup/run'

/** Reading every table and uploading two files can take a while. */
export const maxDuration = 60

const deps: BackupDeps = {
  exportJson: () => exportJson(createServiceDb()),
  exportSheet: () => exportSheet(createServiceDb()),
  upload: uploadToDrive,
  list: listBackupNames,
  deleteFile,
  record: async (run) => {
    await createServiceDb().query('insert into public.backup_runs (ok, file_name, error) values ($1, $2, $3)', [
      run.ok,
      run.file_name,
      run.error,
    ])
  },
}

/** The weekly backup, called by Vercel Cron (see vercel.json) with the CRON_SECRET. */
export async function GET(request: Request) {
  // Always run on request, never at build time.
  await connection()
  return handleBackupRequest(request, deps)
}
