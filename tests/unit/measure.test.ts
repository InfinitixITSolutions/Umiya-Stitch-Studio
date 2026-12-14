import { parseMeasure, formatMeasure, applyChip } from '@/lib/measure'

describe('parseMeasure', () => {
  it.each([
    ['39', { v: 39, loose: false }],
    ['39½', { v: 39.5, loose: false }],
    ['39 1/2', { v: 39.5, loose: false }],
    ['39.5', { v: 39.5, loose: false }],
    ['39॥', { v: 39.5, loose: false }],
    ['19½+', { v: 19.5, loose: true }],
    ['14¼', { v: 14.25, loose: false }],
    ['14 3/4', { v: 14.75, loose: false }],
    ['39.25', { v: 39.25, loose: false }],
    ['14.75+', { v: 14.75, loose: true }],
    ['  18 ', { v: 18, loose: false }],
  ])('parses %s', (input, expected) => expect(parseMeasure(input)).toEqual(expected))

  it.each(['', 'abc', '39.3', '0', '-2', '+', '200'])('rejects %s', (input) =>
    expect(parseMeasure(input)).toBeNull())
})

describe('formatMeasure', () => {
  it.each([
    [{ v: 39.5, loose: false }, '39.5'],
    [{ v: 19.5, loose: true }, '19.5+'],
    [{ v: 18, loose: false }, '18'],
    [{ v: 14.25, loose: false }, '14.25'],
    [{ v: 14.75, loose: true }, '14.75+'],
    [{ v: 0.5, loose: false }, '0.5'],
  ])('formats %o as %s', (m, out) => expect(formatMeasure(m)).toBe(out))
})

describe('applyChip', () => {
  it('adds a fraction', () => expect(applyChip('39', '.5')).toBe('39.5'))
  it('replaces a fraction', () => expect(applyChip('39.5', '.25')).toBe('39.25'))
  it('removes the fraction when its chip is tapped again', () => expect(applyChip('39.75', '.75')).toBe('39'))
  it('replaces a fraction typed in the old notation', () => expect(applyChip('39½', '.25')).toBe('39.25'))
  it('adds loose', () => expect(applyChip('39.5', '+')).toBe('39.5+'))
  it('toggles loose off', () => expect(applyChip('39.5+', '+')).toBe('39.5'))
  it('keeps loose when changing fraction', () => expect(applyChip('39.5+', '.75')).toBe('39.75+'))
  it('does nothing before a whole number is typed', () => expect(applyChip('', '.5')).toBe(''))
})
