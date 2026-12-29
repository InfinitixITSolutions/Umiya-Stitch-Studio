/** What the slip prints on: an A5 sheet, or a thermal printer's roll. */
export const SLIP_PAPERS = ['a5', '80mm', '58mm'] as const
export type SlipPaper = (typeof SLIP_PAPERS)[number]
export type RollPaper = Exclude<SlipPaper, 'a5'>

export const SLIP_PAPER_LABEL: Record<SlipPaper, string> = { a5: 'A5', '80mm': '80 mm', '58mm': '58 mm' }

/** How large the text is on a roll. A5 has one size. */
export const SLIP_TEXT_SIZES = ['normal', 'large', 'xlarge'] as const
export type SlipTextSize = (typeof SLIP_TEXT_SIZES)[number]

export const SLIP_TEXT_SIZE_LABEL: Record<SlipTextSize, string> = { normal: 'Normal', large: 'Large', xlarge: 'Extra large' }

/** A thermal printer leaves a strip blank on both sides: this much of the roll takes print. */
export const PRINTED_WIDTH_MM: Record<RollPaper, number> = { '80mm': 72, '58mm': 48 }
const ROLL_WIDTH_MM: Record<RollPaper, number> = { '80mm': 80, '58mm': 58 }

/** Sizes in points, which are the same on the screen and on paper. */
export type RollText = { label: number; value: number; body: number; title: number }
export const ROLL_TEXT: Record<SlipTextSize, RollText> = {
  normal: { label: 10, value: 16, body: 11, title: 14 },
  large: { label: 12, value: 22, body: 13, title: 17 },
  xlarge: { label: 14, value: 28, body: 15, title: 20 },
}

/** Measurements side by side, where the value's size leaves room for two on the roll. */
export function valuesPerRow(paper: RollPaper, size: SlipTextSize): 1 | 2 {
  if (size === 'normal') return 2
  return size === 'large' && paper === '80mm' ? 2 : 1
}

/** Half a row holds "140.25+" on the wide roll and "40.25+" on the narrow one. Anything longer gets the row, so nothing is split. */
export function takesWholeRow(paper: RollPaper, shown: string): boolean {
  return shown.length > (paper === '80mm' ? 7 : 6)
}

const MM_PER_PX = 25.4 / 96
const END_MARGIN_MM = 3

/**
 * The page to print on. CSS has no "as long as it needs to be" for a page, so a roll's page is made
 * to the slip's height: a fixed length would feed blank paper, or cut a long slip into pages.
 */
export function pageRule(paper: SlipPaper, heightPx: number): string {
  if (paper === 'a5') return '@page { size: A5; margin: 8mm; }'
  const width = ROLL_WIDTH_MM[paper]
  // 2 mm to spare, so rounding never pushes the last line onto a second page.
  const needed = Math.ceil(heightPx * MM_PER_PX + 2 * END_MARGIN_MM + 2)
  // A page wider than it is long is landscape, which some printers turn sideways.
  const length = Math.max(needed, width + 1)
  return `@page { size: ${width}mm ${length}mm; margin: ${END_MARGIN_MM}mm ${(width - PRINTED_WIDTH_MM[paper]) / 2}mm; }`
}
