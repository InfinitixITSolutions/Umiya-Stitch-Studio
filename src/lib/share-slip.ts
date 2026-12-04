import { toBlob as htmlToBlob } from 'html-to-image'

type Deps = {
  /** Makes the picture of the slip (html-to-image by default). */
  toBlob?: (node: HTMLElement) => Promise<Blob>
  nav?: Navigator
}

/**
 * Makes a picture of the slip and opens the phone's share sheet with it, for WhatsApp and the
 * like. Where pictures cannot be shared (most computers), it is downloaded instead. A share
 * sheet the owner closes rejects with an AbortError, which callers can let pass quietly.
 */
export async function shareSlip(node: HTMLElement, slipNo: number, deps: Deps = {}): Promise<'shared' | 'downloaded'> {
  const { toBlob = slipPicture, nav = navigator } = deps
  const picture = await toBlob(node)
  const name = `slip-${slipNo}.png`
  const file = new File([picture], name, { type: 'image/png' })

  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: `Slip #${slipNo}` })
    return 'shared'
  }

  const url = URL.createObjectURL(picture)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // The download has started by then; the picture can go.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

async function slipPicture(node: HTMLElement): Promise<Blob> {
  // Twice the screen's pixels, so the text stays sharp when the picture is zoomed.
  const picture = await htmlToBlob(node, { pixelRatio: 2, backgroundColor: '#ffffff' })
  if (!picture) throw new Error('Could not make a picture of the slip')
  return picture
}
