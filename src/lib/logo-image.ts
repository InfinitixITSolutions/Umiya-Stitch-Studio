/** The longest side of a saved logo, in pixels. It is shown at most 64 px high, so this is sharp on any phone. */
export const LOGO_MAX_SIDE = 320

/** Bigger than this (as text) and the logo is saved as a JPEG instead of a PNG. */
const PNG_MAX_CHARS = 150_000

/** What a file that cannot be used as a logo says. */
export const LOGO_FILE_MESSAGE = 'This picture cannot be used. Choose a PNG or JPG.'

/** The size a picture is drawn at so that its longest side is at most `max` (never enlarged). */
export function fitInside(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** A chosen picture, shrunk and turned into a data URL ready to save. Throws LOGO_FILE_MESSAGE when it is not a picture. */
export async function logoFromFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(LOGO_FILE_MESSAGE)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(LOGO_FILE_MESSAGE)
  }
  try {
    const size = fitInside(bitmap.width, bitmap.height, LOGO_MAX_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error(LOGO_FILE_MESSAGE)
    context.drawImage(bitmap, 0, 0, size.width, size.height)
    const png = canvas.toDataURL('image/png')
    if (png.length <= PNG_MAX_CHARS) return png

    // A photo-like logo is big as a PNG: put it on white and save it as a JPEG.
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size.width, size.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    bitmap.close()
  }
}
