export type ShareResult = 'shared' | 'downloaded' | 'cancelled'

type Deps = {
  toBlob?: (node: HTMLElement) => Promise<Blob | null>
  nav?: Navigator
  download?: (blob: Blob, fileName: string) => void
}

const drawSlip = async (node: HTMLElement) =>
  (await import('html-to-image')).toBlob(node, { pixelRatio: 2, backgroundColor: '#ffffff' })

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Picture of the slip -> phone share sheet (WhatsApp etc.), or a download where sharing files isn't supported. */
export async function shareSlip(node: HTMLElement, slipNo: number, deps: Deps = {}): Promise<ShareResult> {
  const blob = await (deps.toBlob ?? drawSlip)(node)
  if (!blob) throw new Error('Could not draw the slip')
  const fileName = `slip-${slipNo}.png`
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = deps.nav ?? navigator

  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: `Slip #${slipNo}` })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      throw e
    }
  }
  ;(deps.download ?? downloadBlob)(blob, fileName)
  return 'downloaded'
}
