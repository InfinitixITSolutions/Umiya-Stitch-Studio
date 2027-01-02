import { parseSheet, sheetLines, sheetParts, singleLabel, splitGarments, type SheetGarment } from '@/lib/measurement-sheet'

const inches = (id: string, label: string, v: number | null) => ({
  id,
  label,
  type: 'number' as const,
  value: v === null ? null : { v, loose: false },
})
const shirt: SheetGarment = {
  garmentTypeId: 'shirt',
  garment: 'Shirt',
  fields: [inches('l', 'Length', 29.5), inches('c', 'Chest', 33.5), inches('x', 'Seat', null)],
}
const kurta: SheetGarment = { garmentTypeId: 'kurta', garment: 'Kurta', fields: [inches('k', 'Length', 39.5)] }

it('gives a garment with several fields a block, one field a single box, and leaves out one with none', () => {
  const garments = [
    { name: 'Koti', fields: [1] },
    { name: 'Pant', fields: [1, 2] },
    { name: 'Cap', fields: [] },
  ]
  expect(splitGarments(garments)).toEqual({ blocks: [garments[1]], singles: [garments[0]] })
})

it('names a single box after its garment, and after its field too when that is not the length', () => {
  expect(singleLabel('Kurta', 'Length')).toBe('Kurta')
  expect(singleLabel('Kurta', ' length ')).toBe('Kurta')
  expect(singleLabel('Kurta', 'Collar type')).toBe('Kurta · Collar type')
})

it('shows the filled measurements: blocks, then the single ones', () => {
  expect(sheetParts([kurta, shirt])).toEqual({
    blocks: [
      {
        id: 'shirt',
        title: 'Shirt',
        fields: [
          { id: 'l', label: 'Length', shown: '29.5' },
          { id: 'c', label: 'Chest', shown: '33.5' },
        ],
      },
    ],
    singles: [{ id: 'kurta', label: 'Kurta', shown: '39.5' }],
  })
  expect(sheetLines([kurta, shirt])).toEqual(['Shirt: Length 29.5 · Chest 33.5', 'Kurta 39.5'])
  expect(sheetLines([])).toEqual([])
})

it('reads a saved sheet, and null for a detailed order', () => {
  const saved = [{ person_id: 'p1', garments: [{ garment_type_id: 'kurta', garment: 'Kurta', fields: kurta.fields }, 'broken'] }]
  expect(parseSheet(saved, { p1: 'Ravi' })).toEqual([{ personId: 'p1', personName: 'Ravi', garments: [kurta] }])
  expect(parseSheet([], {})).toEqual([])
  expect(parseSheet(null, {})).toBeNull()
})
