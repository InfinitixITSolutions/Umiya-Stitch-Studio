/**
 * The shop's measurement notation: a whole number with an optional ¼ ½ ¾
 * (also typed as "1/2", ".5" or the Gujarati "॥") and an optional "+" that
 * marks the piece as loose. Example: 19½+ = 19.5, loose.
 */
export type MeasureValue = { v: number; loose: boolean }

export const FRACTION_CHIPS = ['¼', '½', '¾'] as const
export type FractionChip = (typeof FRACTION_CHIPS)[number]
export type Chip = FractionChip | '+'

/** Values must be greater than 0 and less than this. */
export const MAX_MEASURE = 200

const GLYPH_VALUE: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '॥': 0.5 }
const VALUE_GLYPH: Record<number, FractionChip> = { 0.25: '¼', 0.5: '½', 0.75: '¾' }

/** Gujarati (૦–૯) and Devanagari (०–९) digits are read as 0–9. */
function toAsciiDigits(s: string): string {
  return s.replace(/[૦-૯०-९]/g, (d) => {
    const code = d.charCodeAt(0)
    return String(code >= 0x0ae6 ? code - 0x0ae6 : code - 0x0966)
  })
}

function splitLoose(input: string): { body: string; loose: boolean } {
  const s = toAsciiDigits(input).trim()
  if (s.endsWith('+')) return { body: s.slice(0, -1).trim(), loose: true }
  return { body: s, loose: false }
}

function parseAmount(body: string): number | null {
  // 39  ·  39.5  ·  39.25
  if (/^\d+(\.\d+)?$/.test(body)) return Number(body)

  // 39½  ·  39 ½  ·  39॥
  let m = /^(\d+)\s*([¼½¾॥])$/.exec(body)
  if (m) return Number(m[1]) + GLYPH_VALUE[m[2]]

  // 39 1/2  ·  14 3/4
  m = /^(\d+)\s+(\d)\/(\d)$/.exec(body)
  if (m) {
    const n = Number(m[2])
    const d = Number(m[3])
    if ((d === 2 || d === 4) && n > 0 && n < d) return Number(m[1]) + n / d
  }
  return null
}

/**
 * Reads what was typed. Returns null for anything that is not a valid
 * measurement, including an empty string (the form treats empty as blank).
 */
export function parseMeasure(input: string): MeasureValue | null {
  const { body, loose } = splitLoose(input)
  if (!body) return null
  const v = parseAmount(body)
  if (v === null || !(v > 0 && v < MAX_MEASURE)) return null
  if (!Number.isInteger(v * 4)) return null // quarter steps only
  return { v, loose }
}

/** 39.5 → "39½", 19.5 loose → "19½+". */
export function formatMeasure(m: MeasureValue): string {
  const whole = Math.floor(m.v)
  const frac = m.v - whole
  const glyph = VALUE_GLYPH[frac]
  let text: string
  if (glyph) text = `${whole > 0 ? whole : ''}${glyph}`
  else if (frac === 0) text = String(whole)
  else text = String(m.v)
  return m.loose ? `${text}+` : text
}

/**
 * Applies a chip tapped under a measurement input.
 * A fraction chip sets the fraction (tapping the one already there removes it);
 * "+" toggles loose. The loose marker survives a fraction change.
 */
export function applyChip(current: string, chip: Chip): string {
  const { body, loose } = splitLoose(current)
  const whole = /^\d*/.exec(body)?.[0] ?? ''
  if (!whole) return current // nothing to attach the chip to yet

  if (chip === '+') return loose ? body : `${body}+`

  const lastChar = body.at(-1) ?? ''
  const currentGlyph = lastChar === '॥' ? '½' : lastChar
  const nextGlyph = currentGlyph === chip ? '' : chip
  return `${whole}${nextGlyph}${loose ? '+' : ''}`
}
