'use client'

import { DownloadIcon } from 'lucide-react'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { SubmitButton } from '@/components/submit-button'

const FILE_NAME = /filename="([^"]+)"/

/** Saves a blob as a file, the way a link with a download name does. */
function saveAs(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * "Download Excel": every customer, order and payment as a spreadsheet, one sheet per table, the same
 * file the weekly backup puts in Drive. It is fetched first, so an ended login or a failure shows a
 * message here and not an error page saved as a file.
 */
export function DownloadExcel() {
  const [pending, startTransition] = useTransition()

  function download() {
    startTransition(async () => {
      try {
        const response = await fetch('/api/export')
        if (response.status === 401) {
          toast.error('You were logged out. Log in again, then download.')
          return
        }
        if (!response.ok) throw new Error(`export answered ${response.status}`)
        const name = FILE_NAME.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'umiya-data.xlsx'
        saveAs(await response.blob(), name)
        toast.success('Excel downloaded')
      } catch {
        toast.error('Could not make the spreadsheet. Check internet and try again.')
      }
    })
  }

  return (
    <SubmitButton type="button" variant="outline" size="lg" pending={pending} pendingText="Preparing…" onPress={download}>
      <DownloadIcon aria-hidden />
      Download Excel
    </SubmitButton>
  )
}
