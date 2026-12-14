import {
  displayValue,
  fromFormText,
  parseSnapshot,
  snapshotValues,
  summarizeSnapshot,
  summarizeValues,
  toFormText,
  type FieldDef,
} from '@/lib/measurement-values'

const fields: FieldDef[] = [
  { id: 'chest', label: 'Chest', type: 'number', choices: null },
  { id: 'seat', label: 'Seat', type: 'number', choices: null },
  { id: 'collar', label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'] },
  { id: 'note', label: 'Note', type: 'text', choices: null },
]

describe('measurement values', () => {
  it('turns stored values into form text', () => {
    expect(toFormText('number', { v: 39.5, loose: true })).toBe('39.5+')
    expect(toFormText('text', { t: 'slim fit' })).toBe('slim fit')
    expect(toFormText('choice', { c: 'Chinese' })).toBe('Chinese')
    expect(toFormText('number', undefined)).toBe('')
    expect(toFormText('number', { t: 'wrong shape' })).toBe('')
  })

  it('turns form text into stored values', () => {
    expect(fromFormText('number', '33½')).toEqual({ ok: true, value: { v: 33.5, loose: false } })
    expect(fromFormText('number', ' 19½+ ')).toEqual({ ok: true, value: { v: 19.5, loose: true } })
    expect(fromFormText('number', '33.3')).toEqual({ ok: false })
    expect(fromFormText('text', '  slim fit ')).toEqual({ ok: true, value: { t: 'slim fit' } })
    expect(fromFormText('choice', 'Chinese')).toEqual({ ok: true, value: { c: 'Chinese' } })
    expect(fromFormText('number', '   ')).toEqual({ ok: true, value: null })
    expect(fromFormText('text', '')).toEqual({ ok: true, value: null })
  })

  it('shows a value the way the shop writes it', () => {
    expect(displayValue('number', { v: 14, loose: false })).toBe('14')
    expect(displayValue('number', { v: 14.75, loose: true })).toBe('14.75+')
    expect(displayValue('choice', { c: 'Regular' })).toBe('Regular')
    expect(displayValue('text', null)).toBeNull()
  })

  it('summarizes a set in field order, skipping blanks and unknown fields', () => {
    const values = {
      seat: { v: 33.5, loose: false },
      chest: { v: 33.5, loose: false },
      collar: { c: 'Chinese' },
      gone: { v: 1, loose: false },
    }
    expect(summarizeValues(fields, values)).toBe('Chest 33.5 · Seat 33.5 · Collar type Chinese')
    expect(summarizeValues(fields, {})).toBe('')
  })

  it('reads the measurements frozen on an order item, with their old labels', () => {
    const snapshot = parseSnapshot({
      garment: 'Shirt',
      fields: [
        { id: 'chest', label: 'Chest', type: 'number', value: { v: 33.5, loose: true } },
        { id: 'collar', label: 'Collar', type: 'choice', value: { c: 'Chinese' } },
        { id: 'broken', label: 'Broken', type: 'colour', value: 1 },
      ],
    })
    expect(snapshot?.fields.map((field) => field.id)).toEqual(['chest', 'collar'])
    expect(summarizeSnapshot(snapshot!)).toBe('Chest 33.5+ · Collar Chinese')
    expect(snapshotValues(snapshot!)).toEqual({ chest: { v: 33.5, loose: true }, collar: { c: 'Chinese' } })
    expect(parseSnapshot(null)).toBeNull()
    expect(parseSnapshot({ fields: [] })).toBeNull()
  })
})
