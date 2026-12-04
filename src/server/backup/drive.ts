import 'server-only'
import { Readable } from 'node:stream'
import { auth, drive, type drive_v3 } from '@googleapis/drive'
import type { BackupFile } from './run'

/**
 * Google Drive, as the shop's Google account, through an OAuth refresh token
 * (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN). Backups go in DRIVE_FOLDER_ID.
 */
function driveClient(): drive_v3.Drive {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error('Google Drive is not set up: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN are needed')
  }
  const client = new auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)
  client.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN })
  return drive({ version: 'v3', auth: client })
}

function folderId(): string {
  const id = process.env.DRIVE_FOLDER_ID
  // Drive ids are letters, digits, - and _; anything else would change the search below.
  if (!id || !/^[\w-]+$/.test(id)) throw new Error('DRIVE_FOLDER_ID is not set to a Drive folder id')
  return id
}

export async function uploadToDrive(files: BackupFile[]): Promise<void> {
  const api = driveClient()
  const parent = folderId()
  for (const file of files) {
    const body = typeof file.body === 'string' ? Buffer.from(file.body, 'utf8') : file.body
    await api.files.create({
      requestBody: { name: file.name, parents: [parent] },
      media: { mimeType: file.mimeType, body: Readable.from([body]) },
      fields: 'id',
    })
  }
}

/** The files in the backup folder, newest first. */
export async function listBackupNames(): Promise<{ id: string; name: string }[]> {
  const api = driveClient()
  const parent = folderId()
  const files: { id: string; name: string }[] = []
  let pageToken: string | undefined
  do {
    const { data } = await api.files.list({
      q: `'${parent}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name)',
      orderBy: 'createdTime desc',
      pageSize: 1000,
      pageToken,
    })
    for (const file of data.files ?? []) if (file.id && file.name) files.push({ id: file.id, name: file.name })
    pageToken = data.nextPageToken ?? undefined
  } while (pageToken)
  return files
}

export async function deleteFile(id: string): Promise<void> {
  await driveClient().files.delete({ fileId: id })
}
