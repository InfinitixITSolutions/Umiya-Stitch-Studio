import type { GarmentDef } from '@/lib/measurement-values'
import {
  buildOrderInput,
  buildSheet,
  draftKey,
  emptyDraft,
  groupKey,
  isBlankDraft,
  loadDraft,
  matchFlow,
  sheetBaselines,
  sheetGroups,
  type BuildContext,
  type DraftItem,
  type OrderDraft,
} from '@/lib/order-draft'
import { orderInputSchema } from '@/lib/order-schema'

const ACCOUNT = 'a0000000-0000-4000-8000-000000000001'
const RAVI = 'b0000000-0000-4000-8000-000000000001'
const MEERA = 'b0000000-0000-4000-8000-000000000002'
const SHIRT = 'c0000000-0000-4000-8000-000000000001'
const KURTA = 'c0000000-0000-4000-8000-000000000002'
const OLD_GARMENT = 'c0000000-0000-4000-8000-000000000009'
const CHEST = 'd0000000-0000-4000-8000-000000000001'
const LENGTH = 'd0000000-0000-4000-8000-000000000002'
const OLD_FIELD = 'd0000000-0000-4000-8000-000000000009'
const inches = (v: number) => ({ v, loose: false })

const garments: GarmentDef[] = [
  { id: SHIRT, name: 'Shirt', fields: [{ id: CHEST, label: 'Chest', type: 'number', choices: null }] },
  { id: KURTA, name: 'Kurta', fields: [{ id: LENGTH, label: 'Length', type: 'number', choices: null }] },
]
const kurtaFor = (personId: string): DraftItem => ({
  key: 'k1',
  personId,
  garmentTypeId: KURTA,
  itemName: 'Kurta',
  qty: 1,
  ratePaise: null,
  notes: '',
})
const context = (over: Partial<BuildContext> = {}): BuildContext => ({
  garments,
  baselines: {},
  today: '2027-01-02',
  keepHiddenValues: false,
  selectable: [RAVI, MEERA],
  ...over,
})

describe('the draft', () => {
  beforeEach(() => localStorage.clear())

  it('starts on the measurements when the flow is Simple', () => {
    expect(emptyDraft(ACCOUNT)).toMatchObject({ flow: 'detailed', step: 1 })
    expect(emptyDraft(ACCOUNT, 'item', 'simple')).toMatchObject({ flow: 'simple', step: 2 })
  })

  it('counts an older draft as Detailed', () => {
    const older: Partial<OrderDraft> = { ...emptyDraft(ACCOUNT), items: [kurtaFor(RAVI)] }
    delete older.flow
    localStorage.setItem(draftKey(ACCOUNT), JSON.stringify(older))
    expect(loadDraft(ACCOUNT)?.flow).toBe('detailed')
  })

  it('moves to the other flow with everything typed, on its first page', () => {
    const draft: OrderDraft = {
      ...emptyDraft(ACCOUNT),
      step: 3,
      items: [kurtaFor(RAVI)],
      measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } },
    }
    expect(matchFlow(draft, 'simple')).toEqual({ ...draft, flow: 'simple', step: 2 })
    expect(matchFlow({ ...draft, flow: 'simple' }, 'detailed')).toEqual({ ...draft, step: 1 })
    expect(matchFlow(draft, 'detailed')).toBe(draft)
  })

  it('is worth keeping with only measurements typed in the Simple flow', () => {
    const typed = (text: string) => ({ ...emptyDraft(ACCOUNT, 'item', 'simple'), measureTexts: { [groupKey(RAVI, SHIRT)]: { [CHEST]: text } } })
    expect(isBlankDraft(typed('33.5'))).toBe(false)
    expect(isBlankDraft(typed(' '))).toBe(true)
  })
})

describe('the sheet sent with a Simple order', () => {
  const simple = (over: Partial<OrderDraft> = {}): OrderDraft => ({
    ...emptyDraft(ACCOUNT, 'item', 'simple'),
    deliveryDate: '2027-01-09',
    items: [kurtaFor(RAVI)],
    ...over,
  })

  it('has every measured garment of the people ordering, ordered or not', () => {
    const baselines = { [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) }, [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }
    const draft = simple({ measureTexts: { [groupKey(RAVI, KURTA)]: { [LENGTH]: '39.5' } } })
    expect(buildSheet(draft, context({ baselines }))).toEqual([
      {
        personId: RAVI,
        garments: [
          // Only what was typed now may become the customer's new measurements.
          { garmentTypeId: SHIRT, values: { [CHEST]: inches(33.5) }, changed: false },
          { garmentTypeId: KURTA, values: { [LENGTH]: inches(39.5) }, changed: true },
        ],
      },
    ])
  })

  it('has someone who was only measured, but not when nothing really changed', () => {
    const baselines = { [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) } }
    const typed = (text: string) => simple({ measureTexts: { [groupKey(MEERA, SHIRT)]: { [CHEST]: text } } })
    expect(buildSheet(typed('31'), context({ baselines })).map((person) => person.personId)).toEqual([RAVI, MEERA])
    expect(buildSheet(typed('30.0'), context({ baselines })).map((person) => person.personId)).toEqual([RAVI])
  })

  it('keeps archived fields and garments of the saved sheet when editing', () => {
    const baselines = {
      [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5), [OLD_FIELD]: inches(12) },
      [groupKey(RAVI, OLD_GARMENT)]: { [OLD_FIELD]: inches(20) },
    }
    expect(buildSheet(simple(), context({ baselines, keepHiddenValues: true, onSheet: [RAVI] }))).toEqual([
      {
        personId: RAVI,
        garments: [
          { garmentTypeId: SHIRT, values: { [OLD_FIELD]: inches(12), [CHEST]: inches(33.5) }, changed: false },
          { garmentTypeId: OLD_GARMENT, values: { [OLD_FIELD]: inches(20) }, changed: false },
        ],
      },
    ])
  })

  it('keeps someone only measured on the saved sheet, unless they moved to another number', () => {
    const editing = { keepHiddenValues: true, onSheet: [RAVI, MEERA] }
    expect(buildSheet(simple(), context(editing)).map((person) => person.personId)).toEqual([RAVI, MEERA])
    expect(buildSheet(simple(), context({ ...editing, selectable: [RAVI] })).map((person) => person.personId)).toEqual([RAVI])
  })

  it('goes with a Simple order only, and passes the schema', () => {
    const input = buildOrderInput(simple(), context())
    expect(input.sheet).toEqual([{ personId: RAVI, garments: [] }])
    expect(orderInputSchema.safeParse(input).success).toBe(true)
    expect(buildOrderInput({ ...simple(), flow: 'detailed' }, context())).not.toHaveProperty('sheet')
  })
})

it('makes one group per garment that has fields', () => {
  expect(sheetGroups(RAVI, [...garments, { id: OLD_GARMENT, name: 'Cap', fields: [] }]).map((group) => group.key)).toEqual([
    groupKey(RAVI, SHIRT),
    groupKey(RAVI, KURTA),
  ])
})

it('an edit starts from the saved sheet, and from current measurements only for people not on it', () => {
  const sheet = [
    {
      personId: RAVI,
      personName: 'Ravi',
      garments: [
        { garmentTypeId: SHIRT, garment: 'Shirt', fields: [{ id: CHEST, label: 'Chest', type: 'number' as const, value: inches(33.5) }] },
      ],
    },
  ]
  const current = {
    [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(36) },
    [groupKey(RAVI, KURTA)]: { [LENGTH]: inches(41) },
    [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) },
    [groupKey(MEERA, OLD_GARMENT)]: { [OLD_FIELD]: inches(9) },
  }
  expect(sheetBaselines(sheet, current, garments)).toEqual({
    [groupKey(RAVI, SHIRT)]: { [CHEST]: inches(33.5) },
    [groupKey(MEERA, SHIRT)]: { [CHEST]: inches(30) },
  })
})
