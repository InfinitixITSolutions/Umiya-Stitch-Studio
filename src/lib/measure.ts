/**
 * Shop measurement notation: a whole number of inches plus ¼ ½ ¾, and a
 * trailing "+" meaning "a little loose". The paper slips write ½ as "॥".
 * Stored as { v, loose }, shown as "39½+".
 */
export type MeasureValue = { v: number; loose: boolean }
export type FractionChip = '¼' | '½' | '¾'

const FRACTION_VALUE: Record<FractionChip, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 }
const SLASH_VALUE: Record<string, number> = { '1/4': 0.25, '1/2': 0.5, '3/4': 0.75 }
const PATTERN = /^(\d{1,3})(?:\s*([¼½¾])|\s+(\d\/\d)|(\.\d+))?$/

export function parseMeasure(input: string): MeasureValue | null {
  let text = input.trim().replace(/॥/g, '½')
  const loose = text.endsWith('+')
  if (loose) text = text.slice(0, -1).trim()

  const match = PATTERN.exec(text)
  if (!match) return null
  const [, whole, chip, slash, decimal] = match

  let fraction = 0
  if (chip) fraction = FRACTION_VALUE[chip as FractionChip]
  else if (slash) {
    if (!(slash in SLASH_VALUE)) return null
    fraction = SLASH_VALUE[slash]
  } else if (decimal) fraction = Number(decimal)

  const v = Number(whole) + fraction
  if (v <= 0 || v >= 200 || !Number.isInteger(v * 4)) return null
  return { v, loose }
}

export function formatMeasure(m: MeasureValue): string {
  const whole = Math.floor(m.v)
  const quarter = Math.round((m.v - whole) * 4)
  const chip = ['', '¼', '½', '¾'][quarter]
  const number = whole === 0 && chip ? chip : `${whole}${chip}`
  return m.loose ? `${number}+` : number
}

/** What a tap on the ¼ ½ ¾ + chips under a measurement field does to its text. */
export function applyChip(current: string, chip: FractionChip | '+'): string {
  let text = current.trim()
  const loose = text.endsWith('+')
  if (loose) text = text.slice(0, -1).trim()

  if (chip === '+') return loose ? text : `${text}+`

  const whole = text
    .replace(/\s*[¼½¾॥]$/, '')
    .replace(/\s+\d\/\d$/, '')
    .replace(/\.\d+$/, '')
  return `${whole}${chip}${loose ? '+' : ''}`
}
