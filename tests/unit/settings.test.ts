import { moveId, validateGarmentName, validateField, describeField } from '@/lib/settings'

describe('moveId', () => {
  const ids = ['shirt', 'pant', 'koti']
  it('moves up', () => expect(moveId(ids, 'pant', 'up')).toEqual(['pant', 'shirt', 'koti']))
  it('moves down', () => expect(moveId(ids, 'pant', 'down')).toEqual(['shirt', 'koti', 'pant']))
  it('keeps the first item when moving up', () => expect(moveId(ids, 'shirt', 'up')).toEqual(ids))
  it('keeps the last item when moving down', () => expect(moveId(ids, 'koti', 'down')).toEqual(ids))
  it('ignores an unknown id', () => expect(moveId(ids, 'safari', 'up')).toEqual(ids))
})

describe('validateGarmentName', () => {
  const existing = ['Shirt', 'Pant', 'Koti']
  it('accepts a new name, trimmed', () => expect(validateGarmentName('  Sherwani ', existing)).toEqual({ ok: true, name: 'Sherwani' }))
  it('needs a name', () => expect(validateGarmentName('   ', existing)).toEqual({ ok: false, error: 'Enter a name' }))
  it('refuses a duplicate, ignoring case', () =>
    expect(validateGarmentName('shirt', existing)).toEqual({ ok: false, error: 'Shirt already exists' }))
  it('allows keeping its own name when renaming', () =>
    expect(validateGarmentName('Koti', existing, 'Koti')).toEqual({ ok: true, name: 'Koti' }))
})

describe('validateField', () => {
  const labels = ['Length', 'Chest']
  it('accepts a number field', () =>
    expect(validateField({ label: ' Hip ', type: 'number', choices: null }, labels, 'Koti'))
      .toEqual({ ok: true, field: { label: 'Hip', type: 'number', choices: null } }))
  it('needs a label', () =>
    expect(validateField({ label: '', type: 'text', choices: null }, labels, 'Koti')).toEqual({ ok: false, error: 'Enter a name for the field' }))
  it('refuses a duplicate label on the same garment', () =>
    expect(validateField({ label: 'chest', type: 'number', choices: null }, labels, 'Koti'))
      .toEqual({ ok: false, error: 'Chest is already on Koti' }))
  it('needs at least one option for a choice', () =>
    expect(validateField({ label: 'Collar type', type: 'choice', choices: [] }, labels, 'Shirt'))
      .toEqual({ ok: false, error: 'Add at least one option' }))
  it('trims options and drops blanks and repeats', () =>
    expect(validateField({ label: 'Collar type', type: 'choice', choices: [' Chinese', 'Regular', 'chinese', ' '] }, labels, 'Shirt'))
      .toEqual({ ok: true, field: { label: 'Collar type', type: 'choice', choices: ['Chinese', 'Regular'] } }))
  it('clears options for non-choice fields', () =>
    expect(validateField({ label: 'Note', type: 'text', choices: ['x'] }, labels, 'Shirt'))
      .toEqual({ ok: true, field: { label: 'Note', type: 'text', choices: null } }))
})

describe('describeField', () => {
  it.each([
    [{ type: 'number', choices: null }, 'Number'],
    [{ type: 'text', choices: null }, 'Text'],
    [{ type: 'choice', choices: ['Chinese'] }, 'Choice · 1 option'],
    [{ type: 'choice', choices: ['Chinese', 'Regular'] }, 'Choice · 2 options'],
  ] as const)('%o → %s', (f, s) => expect(describeField({ id: 'x', label: 'x', ...f, choices: f.choices ? [...f.choices] : null })).toBe(s))
})
