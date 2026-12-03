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
    ['  18 ', { v: 18, loose: false }],
  ])('parses %s', (input, expected) => expect(parseMeasure(input)).toEqual(expected))

  it.each(['', 'abc', '39.3', '0', '-2', '+', '200'])('rejects %s', (input) =>
    expect(parseMeasure(input)).toBeNull())
})

describe('formatMeasure', () => {
  it.each([
    [{ v: 39.5, loose: false }, '39½'],
    [{ v: 19.5, loose: true }, '19½+'],
    [{ v: 18, loose: false }, '18'],
    [{ v: 14.25, loose: false }, '14¼'],
    [{ v: 14.75, loose: true }, '14¾+'],
  ])('formats %o as %s', (m, out) => expect(formatMeasure(m)).toBe(out))
})

describe('applyChip', () => {
  it('adds a fraction', () => expect(applyChip('39', '½')).toBe('39½'))
  it('replaces a fraction', () => expect(applyChip('39½', '¼')).toBe('39¼'))
  it('adds loose', () => expect(applyChip('39½', '+')).toBe('39½+'))
  it('toggles loose off', () => expect(applyChip('39½+', '+')).toBe('39½'))
  it('keeps loose when changing fraction', () => expect(applyChip('39½+', '¾')).toBe('39¾+'))
})
