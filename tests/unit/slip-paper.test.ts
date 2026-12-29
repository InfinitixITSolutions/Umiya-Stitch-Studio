import { pageRule, ROLL_TEXT, takesWholeRow, valuesPerRow } from '@/lib/slip-paper'

const sizeOf = (rule: string) => /size: (\d+)mm (\d+)mm/.exec(rule)?.slice(1).map(Number) ?? []

it('leaves the A5 page as it was', () => {
  expect(pageRule('a5', 500)).toBe('@page { size: A5; margin: 8mm; }')
})

it('makes a roll page as wide as the roll and long enough for the slip', () => {
  // 960 CSS px = 254 mm.
  const [width, length] = sizeOf(pageRule('80mm', 960))
  expect(width).toBe(80)
  expect(length).toBeGreaterThanOrEqual(254 + 6)
  expect(length).toBeLessThan(254 + 12)
  expect(pageRule('80mm', 960)).toContain('margin: 3mm 4mm')
  expect(sizeOf(pageRule('58mm', 960))[0]).toBe(58)
  expect(pageRule('58mm', 960)).toContain('margin: 3mm 5mm')
})

it('keeps a short slip longer than it is wide, so a printer does not turn it sideways', () => {
  const [width, length] = sizeOf(pageRule('80mm', 40))
  expect(length).toBeGreaterThan(width)
})

it('has the approved text sizes', () => {
  expect(ROLL_TEXT.normal).toMatchObject({ label: 10, value: 16 })
  expect(ROLL_TEXT.large).toMatchObject({ label: 12, value: 22 })
  expect(ROLL_TEXT.xlarge).toMatchObject({ label: 14, value: 28 })
})

it('puts two measurements in a row only where they fit', () => {
  expect((['normal', 'large', 'xlarge'] as const).map((size) => valuesPerRow('80mm', size))).toEqual([2, 2, 1])
  expect((['normal', 'large', 'xlarge'] as const).map((size) => valuesPerRow('58mm', size))).toEqual([2, 1, 1])
})

it('gives a long value the whole row', () => {
  expect(takesWholeRow('80mm', '140.25+')).toBe(false)
  expect(takesWholeRow('80mm', 'Mandarin collar')).toBe(true)
  // Half of the narrow roll is too small for it: the "+" would drop to the next line.
  expect(takesWholeRow('58mm', '140.25+')).toBe(true)
  expect(takesWholeRow('58mm', '40.25+')).toBe(false)
})
