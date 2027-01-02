/**
 * The order form's state, kept in this phone's storage while it is typed so that a
 * dropped connection, a closed tab or a reload loses nothing. It holds what was typed
 * (an empty rate, a half-typed measurement), so it is not yet an OrderInput:
 * buildOrderInput turns it into one when the order is saved.
 */
import { z } from 'zod'
import { storedValueSchema } from './measurement-schema'
import type { SheetPerson } from './measurement-sheet'
import { formatRupees } from './money'
import {
  fromFormText,
  snapshotValues,
  toFormText,
  type FieldDef,
  type GarmentDef,
  type StoredValue,
  type StoredValues,
} from './measurement-values'
import {
  computeTotals,
  MAX_AMOUNT_PAISE,
  MAX_ITEM_NOTE,
  MAX_ITEMS,
  MAX_QTY,
  MAX_TAILOR_NAME,
  ORDER_FLOWS,
  ORDER_MESSAGES,
  PAYMENT_METHODS,
  PRICING_MODES,
  type OrderFlow,
  type OrderInput,
  type OrderSheetInput,
  type OrderTotals,
  type PricingMode,
} from './order-schema'

const DRAFT_VERSION = 'v1'

const draftItemSchema = z.object({
  /** Tells the lines apart on screen; a saved item also has `id`. */
  key: z.string().min(1).max(64),
  id: z.guid().optional(),
  personId: z.guid(),
  garmentTypeId: z.guid().nullable(),
  /** What an "Other" line is called; for a garment, its name (shown if the garment is later archived). */
  itemName: z.string().max(80),
  qty: z.number().int().min(1).max(MAX_QTY),
  ratePaise: z.number().int().min(0).max(MAX_AMOUNT_PAISE).nullable(),
  notes: z.string().max(MAX_ITEM_NOTE),
})

const draftSchema = z.object({
  clientRef: z.guid(),
  accountId: z.guid(),
  step: z.literal([1, 2, 3]),
  /** How the shop priced orders when this was typed. Drafts saved before one-total orders existed were item-priced. */
  pricing: z.enum(PRICING_MODES).default('item'),
  /** The flow this was typed in. Drafts saved before there were two are Detailed. */
  flow: z.enum(ORDER_FLOWS).default('detailed'),
  items: z.array(draftItemSchema).max(MAX_ITEMS),
  /** Measurement text typed on this order, by card (`groupKey`) and field id. Untouched fields follow the baseline. */
  measureTexts: z.record(z.string(), z.record(z.string(), z.string())),
  /** '' means today. */
  bookingDate: z.union([z.literal(''), z.iso.date()]),
  /** '' until chosen. */
  deliveryDate: z.union([z.literal(''), z.iso.date()]),
  adjustment: z.enum(['discount', 'extra']),
  adjustmentPaise: z.number().int().min(0).max(MAX_AMOUNT_PAISE).nullable(),
  /** The one amount for the whole order (a shop that prices one total per order). Drafts saved before this existed have none. */
  totalPaise: z.number().int().min(0).max(MAX_AMOUNT_PAISE).nullable().default(null),
  /** A tailor picked from the shop's list. Drafts saved before tailors existed have none. */
  tailorId: z.guid().nullable().default(null),
  /** A one-off tailor name typed under "Other": null when Other is not picked, '' while it is picked and still empty. */
  tailorOther: z.string().max(MAX_TAILOR_NAME).nullable().default(null),
  advancePaise: z.number().int().min(0).max(MAX_AMOUNT_PAISE).nullable(),
  advanceMethod: z.enum(PAYMENT_METHODS),
  notes: z.string().max(500),
})

export type OrderDraft = z.infer<typeof draftSchema>
export type DraftItem = OrderDraft['items'][number]
export type OrderStep = OrderDraft['step']

/** A random v4 UUID. Phones that open the app over plain http (a local network) have no randomUUID. */
export function newClientRef(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The Simple flow has steps 2 and 3 only: the measurements, then quantity with the payment. */
const FIRST_STEP: Record<OrderFlow, OrderStep> = { detailed: 1, simple: 2 }

/** A new, empty order. Its clientRef stays with it until it is saved. */
export function emptyDraft(accountId: string, pricing: PricingMode = 'item', flow: OrderFlow = 'detailed'): OrderDraft {
  return {
    clientRef: newClientRef(),
    accountId,
    step: FIRST_STEP[flow],
    pricing,
    flow,
    items: [],
    measureTexts: {},
    bookingDate: '',
    deliveryDate: '',
    adjustment: 'discount',
    adjustmentPaise: null,
    totalPaise: null,
    tailorId: null,
    tailorOther: null,
    advancePaise: null,
    advanceMethod: 'cash',
    notes: '',
  }
}

/** Nothing worth keeping has been entered. In the Simple flow the measurements come first, so they count. */
export function isBlankDraft(draft: OrderDraft): boolean {
  const measured =
    draft.flow === 'simple' && Object.values(draft.measureTexts).some((texts) => Object.values(texts).some((text) => text.trim() !== ''))
  return !measured && draft.items.length === 0 && !draft.notes.trim() && !draft.deliveryDate && !draft.advancePaise && !draft.adjustmentPaise && !draft.totalPaise
}

export const draftKey = (accountId: string) => `umiya:order-draft:${accountId}:${DRAFT_VERSION}`

export function saveDraft(accountId: string, draft: OrderDraft): void {
  try {
    localStorage.setItem(draftKey(accountId), JSON.stringify(draft))
  } catch {
    // Storage full or blocked (private browsing): the order is still on screen.
  }
}

/** The unsaved order for this customer, or null when there is none (or it cannot be read). */
export function loadDraft(accountId: string): OrderDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(accountId))
    if (!raw) return null
    const parsed = draftSchema.safeParse(JSON.parse(raw))
    return parsed.success && parsed.data.accountId === accountId ? parsed.data : null
  } catch {
    return null
  }
}

export function clearDraft(accountId: string): void {
  try {
    localStorage.removeItem(draftKey(accountId))
  } catch {
    // Nothing to clear.
  }
}

/**
 * A restored draft, made to fit the shop's pricing setting as it is now. The setting can change between
 * typing an order and coming back to it, and what was typed must not vanish: the rates of an item-priced
 * draft become the order total (discount or extra included), and a typed total is dropped when items are
 * priced one by one. `notice` says so to the person when something was typed and so has moved or gone.
 */
export function matchPricing(draft: OrderDraft, pricing: PricingMode): { draft: OrderDraft; notice: string | null } {
  if (draft.pricing === pricing) return { draft, notice: null }

  if (pricing === 'total') {
    if (draft.totalPaise !== null) return { draft: { ...draft, pricing }, notice: null }
    const typed = Math.max(0, draftTotals(draft, 0).totalPaise)
    const converted: OrderDraft = { ...draft, pricing, totalPaise: typed > 0 ? typed : null, adjustmentPaise: null }
    if (typed === 0) return { draft: converted, notice: null }
    return {
      draft: converted,
      notice: `The shop now prices one total per order. The rates you typed came to ${formatRupees(typed)}, now the order total. Check it on the last step.`,
    }
  }

  const dropped = draft.totalPaise ?? 0
  const converted: OrderDraft = { ...draft, pricing, totalPaise: null }
  if (dropped === 0) return { draft: converted, notice: null }
  return {
    draft: converted,
    notice: `The shop now prices each item. The order total you typed (${formatRupees(dropped)}) was dropped: enter a rate on each item.`,
  }
}

/** A restored draft in the flow the shop uses now. Both flows keep what is typed the same way, so nothing is lost. */
export function matchFlow(draft: OrderDraft, flow: OrderFlow): OrderDraft {
  return draft.flow === flow ? draft : { ...draft, flow, step: FIRST_STEP[flow] }
}

/** "Shirt", or what an "Other" line is called ("Other item" until it is named). */
export function itemDisplayName(item: Pick<DraftItem, 'garmentTypeId' | 'itemName'>, garments: readonly GarmentDef[]): string {
  if (item.garmentTypeId === null) return item.itemName.trim() || 'Other item'
  return garments.find((garment) => garment.id === item.garmentTypeId)?.name ?? (item.itemName || 'Garment')
}

// ── Measurement cards: one per person and garment on the order ──────────────

export const groupKey = (personId: string, garmentTypeId: string) => `${personId}:${garmentTypeId}`

export type MeasureGroup = { key: string; personId: string; garment: GarmentDef; qty: number }

/** One measurement card per person and garment (two shirts for one person share a card), in the order added. */
export function measureGroups(items: readonly DraftItem[], garments: readonly GarmentDef[]): MeasureGroup[] {
  const byId = new Map(garments.map((garment) => [garment.id, garment]))
  const groups = new Map<string, MeasureGroup>()
  for (const item of items) {
    const garment = item.garmentTypeId ? byId.get(item.garmentTypeId) : undefined
    if (!garment || garment.fields.length === 0) continue
    const key = groupKey(item.personId, garment.id)
    const group = groups.get(key)
    if (group) group.qty += item.qty
    else groups.set(key, { key, personId: item.personId, garment, qty: item.qty })
  }
  return [...groups.values()]
}

/** Every garment a person can be measured for, for the sheet of the Simple flow. */
export function sheetGroups(personId: string, garments: readonly GarmentDef[]): MeasureGroup[] {
  return garments
    .filter((garment) => garment.fields.length > 0)
    .map((garment) => ({ key: groupKey(personId, garment.id), personId, garment, qty: 0 }))
}

/**
 * Where the sheet starts when a Simple order is edited: as it was saved. Someone not on the saved sheet
 * starts from their current measurements. A garment left blank at booking stays blank, so saving an
 * untouched order changes nothing.
 */
export function sheetBaselines(
  sheet: readonly SheetPerson[],
  current: Record<string, StoredValues>,
  garments: readonly GarmentDef[],
): Record<string, StoredValues> {
  const onSheet = new Set(sheet.map((person) => person.personId))
  const inUse = new Set(garments.map((garment) => garment.id))
  const others = Object.entries(current).filter(([key]) => {
    const [personId, garmentTypeId] = key.split(':')
    return !onSheet.has(personId) && inUse.has(garmentTypeId)
  })
  const saved = sheet.flatMap((person) =>
    person.garments.map((garment) => [groupKey(person.personId, garment.garmentTypeId), snapshotValues(garment)] as const),
  )
  return Object.fromEntries([...others, ...saved])
}

/** The text each field of a card starts from: the person's current measurements (or, when editing, the order's own). */
export function startTexts(fields: readonly FieldDef[], baseline: StoredValues | undefined): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field.id, toFormText(field.type, baseline?.[field.id])]))
}

/** What a card shows: what was typed on this order, else where it started. */
export function cardTexts(
  draft: Pick<OrderDraft, 'measureTexts'>,
  key: string,
  fields: readonly FieldDef[],
  baseline: StoredValues | undefined,
): Record<string, string> {
  return { ...startTexts(fields, baseline), ...draft.measureTexts[key] }
}

function sameValue(field: FieldDef, a: string, b: string): boolean {
  const left = fromFormText(field.type, a)
  const right = fromFormText(field.type, b)
  if (left.ok && right.ok) return JSON.stringify(left.value) === JSON.stringify(right.value)
  return a.trim() === b.trim()
}

/** Whether any value differs from where the card started ("33.50" and "33.5" are the same). */
export function cardChanged(fields: readonly FieldDef[], texts: Record<string, string>, start: Record<string, string>): boolean {
  return fields.some((field) => !sameValue(field, texts[field.id] ?? '', start[field.id] ?? ''))
}

/** Fields whose text cannot be read (a number not in shop notation). */
export function invalidFields(fields: readonly FieldDef[], texts: Record<string, string>): FieldDef[] {
  return fields.filter((field) => !fromFormText(field.type, texts[field.id] ?? '').ok)
}

/** The filled fields of a card in stored shape. */
export function cardValues(fields: readonly FieldDef[], texts: Record<string, string>): Record<string, StoredValue> {
  const values: Record<string, StoredValue> = {}
  for (const field of fields) {
    const read = fromFormText(field.type, texts[field.id] ?? '')
    if (read.ok && read.value) values[field.id] = read.value
  }
  return values
}

// ── Checks before moving to the next step ───────────────────────────────────

/** Messages keyed like the schema's paths: "items", "items.0.ratePaise", "deliveryDate". */
export type FormErrors = Record<string, string>

export function itemsStepErrors(draft: OrderDraft): FormErrors {
  if (draft.items.length === 0) return { items: ORDER_MESSAGES.noItems }
  const errors: FormErrors = {}
  draft.items.forEach((item, index) => {
    if (item.garmentTypeId === null && !item.itemName.trim()) errors[`items.${index}.itemName`] = ORDER_MESSAGES.itemName
  })
  return errors
}

export function paymentStepErrors(draft: OrderDraft, today: string, pricing: PricingMode = 'item'): FormErrors {
  const errors: FormErrors = {}
  const booking = draft.bookingDate || today
  if (!draft.deliveryDate) errors.deliveryDate = ORDER_MESSAGES.deliveryDate
  else if (draft.deliveryDate < booking) errors.deliveryDate = ORDER_MESSAGES.deliveryBeforeBooking
  if (pricing === 'item' && draft.adjustment === 'discount' && (draft.adjustmentPaise ?? 0) > draftTotals(draft, 0).itemsPaise) {
    errors.adjustmentPaise = ORDER_MESSAGES.discountTooBig
  }
  return errors
}

/** Negative for a discount, positive for an extra charge. */
export function signedAdjustment(draft: Pick<OrderDraft, 'adjustment' | 'adjustmentPaise'>): number {
  const amount = draft.adjustmentPaise ?? 0
  if (amount === 0) return 0
  return draft.adjustment === 'discount' ? -amount : amount
}

/** Totals while typing; a line without a rate counts as ₹0. With one total per order, that amount is the total. */
export function draftTotals(draft: OrderDraft, paidPaise: number, pricing: PricingMode = 'item'): OrderTotals {
  if (pricing === 'total') return computeTotals([], 0, paidPaise, draft.totalPaise ?? 0)
  return computeTotals(
    draft.items.map((item) => ({ qty: item.qty, ratePaise: item.ratePaise ?? 0 })),
    signedAdjustment(draft),
    paidPaise,
  )
}

// ── Saving ──────────────────────────────────────────────────────────────────

export type BuildContext = {
  garments: readonly GarmentDef[]
  /** Where each card started, by groupKey. */
  baselines: Record<string, StoredValues>
  today: string
  /** Whether items carry their rates or the whole order has one amount. Defaults to each item. */
  pricing?: PricingMode
  /**
   * Editing: keep the values of fields no longer shown (archived since the order was saved),
   * so an untouched item keeps its frozen measurements exactly.
   */
  keepHiddenValues: boolean
  /** Simple flow: the family members on this mobile number, in their order. */
  selectable?: readonly string[]
  /** Simple flow, editing: who is on the sheet saved with the order. */
  onSheet?: readonly string[]
}

function hiddenValues(baseline: StoredValues, fields: readonly FieldDef[]): Record<string, StoredValue> {
  const shown = new Set(fields.map((field) => field.id))
  const kept: Record<string, StoredValue> = {}
  for (const [id, value] of Object.entries(baseline)) {
    const parsed = storedValueSchema.safeParse(value)
    if (!shown.has(id) && parsed.success) kept[id] = parsed.data
  }
  return kept
}

function itemValues(
  draft: OrderDraft,
  personId: string,
  garmentTypeId: string,
  garment: GarmentDef | undefined,
  context: BuildContext,
): Record<string, StoredValue> | null {
  const key = groupKey(personId, garmentTypeId)
  const baseline = context.baselines[key] ?? {}
  const fields = garment?.fields ?? []
  const shown = garment ? cardValues(fields, cardTexts(draft, key, fields, baseline)) : {}
  const values = { ...(context.keepHiddenValues ? hiddenValues(baseline, fields) : {}), ...shown }
  return Object.keys(values).length > 0 ? values : null
}

/**
 * The sheet to save: everyone with a line on the order, everyone whose measurements were changed, and
 * whoever is already on the saved sheet. Someone who moved to another mobile number is left out, unless
 * they have a line (the save then says so).
 */
export function buildSheet(draft: OrderDraft, context: BuildContext): OrderSheetInput {
  const ordering = new Set(draft.items.map((item) => item.personId))
  const onSheet = new Set(context.onSheet ?? [])
  const changedOf = (personId: string) =>
    new Set(
      sheetGroups(personId, context.garments)
        .filter(({ key, garment: { fields } }) =>
          cardChanged(fields, cardTexts(draft, key, fields, context.baselines[key]), startTexts(fields, context.baselines[key])),
        )
        .map(({ garment }) => garment.id),
    )
  const people = [...new Set([...(context.selectable ?? []), ...ordering])].filter(
    (personId) => ordering.has(personId) || onSheet.has(personId) || changedOf(personId).size > 0,
  )
  const byId = new Map(context.garments.map((garment) => [garment.id, garment]))

  return people.map((personId) => {
    const ids = new Set(byId.keys())
    const changed = changedOf(personId)
    if (context.keepHiddenValues) {
      // Garments archived since the order was booked stay on its sheet.
      for (const key of Object.keys(context.baselines)) {
        const [owner, garmentTypeId] = key.split(':')
        if (owner === personId) ids.add(garmentTypeId)
      }
    }
    return {
      personId,
      garments: [...ids].flatMap((garmentTypeId) => {
        const values = itemValues(draft, personId, garmentTypeId, byId.get(garmentTypeId), context)
        return values ? [{ garmentTypeId, values, changed: changed.has(garmentTypeId) }] : []
      }),
    }
  })
}

/** The order to send. Call it once the step checks pass (an empty rate is sent as ₹0: the price is set later). */
export function buildOrderInput(draft: OrderDraft, context: BuildContext): OrderInput {
  const garments = new Map(context.garments.map((garment) => [garment.id, garment]))
  const oneTotal = context.pricing === 'total'
  return {
    clientRef: draft.clientRef,
    accountId: draft.accountId,
    bookingDate: draft.bookingDate || context.today,
    deliveryDate: draft.deliveryDate,
    adjustmentPaise: oneTotal ? 0 : signedAdjustment(draft),
    // A blank total is kept as ₹0 (not set yet), so the order stays a one-total order.
    fixedTotalPaise: oneTotal ? (draft.totalPaise ?? 0) : null,
    // A typed one-off name wins over a listed tailor, so what was typed is never dropped.
    tailorId: draft.tailorOther === null ? draft.tailorId : null,
    tailorName: draft.tailorOther === null ? null : draft.tailorOther.trim() || null,
    notes: draft.notes.trim(),
    items: draft.items.map((item) => {
      const common = {
        ...(item.id ? { id: item.id } : {}),
        personId: item.personId,
        qty: item.qty,
        ratePaise: oneTotal ? 0 : (item.ratePaise ?? 0),
        notes: item.notes,
      }
      if (item.garmentTypeId === null) {
        return { ...common, garmentTypeId: null, itemName: item.itemName.trim(), values: null }
      }
      const garment = garments.get(item.garmentTypeId)
      return { ...common, garmentTypeId: item.garmentTypeId, itemName: null, values: itemValues(draft, item.personId, item.garmentTypeId, garment, context) }
    }),
    advancePaise: draft.advancePaise ?? 0,
    advanceMethod: draft.advanceMethod,
    ...(draft.flow === 'simple' ? { sheet: buildSheet(draft, context) } : {}),
  }
}
