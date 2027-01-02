'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import {
  fail,
  fieldErrorsOf,
  LOGGED_OUT_MESSAGE,
  NOT_SAVED_MESSAGE,
  ok,
  type ActionFailure,
  type ActionResult,
} from '@/lib/action-result'
import { ORDER_FLOWS, PRICING_MODES, type OrderFlow, type PricingMode } from '@/lib/order-schema'
import {
  fieldInputSchema,
  garmentNameSchema,
  logoSchema,
  SETTINGS_MESSAGES,
  shopSchema,
  slipStartSchema,
  tailorNameSchema,
  type FieldInput,
  type ShopInput,
} from '@/lib/settings-schema'
import { SLIP_PAPERS, SLIP_TEXT_SIZES, type SlipPaper, type SlipTextSize } from '@/lib/slip-paper'
import { getDb, getUserId, type DB } from '@/server/db'

const CHECK = 'Check the highlighted fields.'
const uuid = z.guid()
const idList = z.array(uuid).max(500)

/** The signed-in user's client, or null when the session has ended. */
async function signedIn(): Promise<DB | null> {
  const db = await getDb()
  return (await getUserId(db)) ? db : null
}

/** A unique index said no: a garment in use already has the name, or a field of the garment the label. */
const isDuplicate = (error: { code?: string } | null) => error?.code === '23505'

function notSaved(what: string, error: { message: string } | null): ActionFailure {
  if (error) console.error(`${what} failed:`, error.message)
  return fail(NOT_SAVED_MESSAGE)
}

/** The shop's name, address and phone, as the slip shows them. */
export async function saveShopAction(input: ShopInput): Promise<ActionResult<null>> {
  const parsed = shopSchema.safeParse(input)
  if (!parsed.success) return fail(CHECK, fieldErrorsOf(parsed.error.issues))
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.attempt(
    'update public.shop_settings set name = $1, address = $2, phone = $3, updated_at = now() where id = 1 returning id',
    [parsed.data.name, parsed.data.address, parsed.data.phone],
  )
  if (error || data.length === 0) return notSaved('save shop', error)
  refresh()
  return ok(null)
}

/** The shop's logo, as a data URL from the phone, or null to remove it. It shows at the top of the slip. */
export async function saveLogoAction(logo: string | null): Promise<ActionResult<null>> {
  const parsed = logoSchema.safeParse(logo)
  if (!parsed.success) return fail(SETTINGS_MESSAGES.logo)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.attempt('update public.shop_settings set logo = $1, updated_at = now() where id = 1 returning id', [parsed.data])
  if (error || data.length === 0) return notSaved('save logo', error)
  refresh()
  return ok(null)
}

/** The number the next slip gets, e.g. to carry on from the paper slip book. It can only go up. */
export async function setSlipStartAction(next: number): Promise<ActionResult<null>> {
  const parsed = slipStartSchema.safeParse(next)
  if (!parsed.success) return fail(CHECK, { next: SETTINGS_MESSAGES.slipStart })
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { error } = await db.rpc('set_slip_start', { p_next: parsed.data })
  if (error) {
    if (error.message === 'slip_start_too_low') {
      const last = error.details ? `the last slip #${error.details}` : 'the last slip number'
      return fail(CHECK, { next: `Must be higher than ${last}` })
    }
    return notSaved('set_slip_start', error)
  }
  refresh()
  return ok(null)
}

/** A new garment, last in the list. */
export async function addGarmentAction(name: string): Promise<ActionResult<{ garmentId: string }>> {
  const parsed = garmentNameSchema.safeParse(name)
  if (!parsed.success) return fail(CHECK, { name: parsed.error.issues[0].message })
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.rpc<string>('add_garment', { p_name: parsed.data })
  if (error) {
    if (error.message === 'name_taken' || isDuplicate(error)) return fail(CHECK, { name: SETTINGS_MESSAGES.garmentNameTaken })
    if (error.message === 'name_required') return fail(CHECK, { name: SETTINGS_MESSAGES.garmentName })
    return notSaved('add_garment', error)
  }
  refresh()
  return ok({ garmentId: data })
}

export async function renameGarmentAction(garmentId: string, name: string): Promise<ActionResult<null>> {
  const parsed = garmentNameSchema.safeParse(name)
  if (!uuid.safeParse(garmentId).success) return fail(NOT_SAVED_MESSAGE)
  if (!parsed.success) return fail(CHECK, { name: parsed.error.issues[0].message })
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.attempt('update public.garment_types set name = $1 where id = $2 returning id', [parsed.data, garmentId])
  if (isDuplicate(error)) return fail(CHECK, { name: SETTINGS_MESSAGES.garmentNameTaken })
  if (error || data.length === 0) return notSaved('rename garment', error)
  refresh()
  return ok(null)
}

/** A new tailor in the shop's list, offered on every new order. */
export async function addTailorAction(name: string): Promise<ActionResult<null>> {
  const parsed = tailorNameSchema.safeParse(name)
  if (!parsed.success) return fail(CHECK, { name: parsed.error.issues[0].message })
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { error } = await db.attempt('insert into public.tailors (name) values ($1)', [parsed.data])
  if (isDuplicate(error)) return fail(CHECK, { name: SETTINGS_MESSAGES.tailorNameTaken })
  if (error) return notSaved('add tailor', error)
  refresh()
  return ok(null)
}

/** Renames a tailor in the list. Orders already given to them keep the name they were booked with. */
export async function renameTailorAction(tailorId: string, name: string): Promise<ActionResult<null>> {
  const parsed = tailorNameSchema.safeParse(name)
  if (!uuid.safeParse(tailorId).success) return fail(NOT_SAVED_MESSAGE)
  if (!parsed.success) return fail(CHECK, { name: parsed.error.issues[0].message })
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.attempt('update public.tailors set name = $1 where id = $2 returning id', [parsed.data, tailorId])
  if (isDuplicate(error)) return fail(CHECK, { name: SETTINGS_MESSAGES.tailorNameTaken })
  if (error || data.length === 0) return notSaved('rename tailor', error)
  refresh()
  return ok(null)
}

/**
 * Removes a tailor from the list. Orders already given to them keep the name they were booked with
 * (the database clears the link, not the name). A tailor that is already gone counts as deleted.
 */
export async function deleteTailorAction(tailorId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(tailorId).success) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { error } = await db.attempt('delete from public.tailors where id = $1', [tailorId])
  if (error) return notSaved('delete tailor', error)
  refresh()
  return ok(null)
}

/** Hides a garment when measuring and booking. Saved measurements and orders keep it. */
export async function archiveGarmentAction(garmentId: string): Promise<ActionResult<null>> {
  return setArchived('garment_types', garmentId, true)
}

export async function restoreGarmentAction(garmentId: string): Promise<ActionResult<null>> {
  return setArchived('garment_types', garmentId, false)
}

/** Puts the garments in use in this order (archived ones stay after them). */
export async function reorderGarmentsAction(ids: string[]): Promise<ActionResult<null>> {
  const parsed = idList.safeParse(ids)
  if (!parsed.success) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { error } = await db.rpc('reorder_garments', { p_ids: parsed.data })
  if (error) return notSaved('reorder_garments', error)
  refresh()
  return ok(null)
}

/** Database errors of add_field and update_field, as messages next to the form's fields. */
function fieldFailure(rpc: string, error: { message: string; code?: string }): ActionFailure {
  switch (error.message) {
    case 'label_required':
      return fail(CHECK, { label: SETTINGS_MESSAGES.label })
    case 'label_taken':
      return fail(CHECK, { label: SETTINGS_MESSAGES.labelTaken })
    case 'choices_required':
      return fail(CHECK, { choices: SETTINGS_MESSAGES.choices })
    case 'type_in_use':
      return fail(CHECK, { type: SETTINGS_MESSAGES.typeInUse })
  }
  if (isDuplicate(error)) return fail(CHECK, { label: SETTINGS_MESSAGES.labelTaken })
  return notSaved(rpc, error)
}

/** A new measurement field, last in the garment's list. Options only count for a Choice field. */
export async function addFieldAction(garmentId: string, field: FieldInput): Promise<ActionResult<{ fieldId: string }>> {
  const parsed = fieldInputSchema.safeParse(field)
  if (!uuid.safeParse(garmentId).success) return fail(NOT_SAVED_MESSAGE)
  if (!parsed.success) return fail(CHECK, fieldErrorsOf(parsed.error.issues))
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { label, type, choices } = parsed.data
  const { data, error } = await db.rpc<string>('add_field', {
    p_garment_type_id: garmentId,
    p_label: label,
    p_type: type,
    p_choices: type === 'choice' ? choices : [],
  })
  if (error) return fieldFailure('add_field', error)
  refresh()
  return ok({ fieldId: data })
}

/** A field's label, type and options. The type stays while saved measurements use the field. */
export async function updateFieldAction(fieldId: string, field: FieldInput): Promise<ActionResult<null>> {
  const parsed = fieldInputSchema.safeParse(field)
  if (!uuid.safeParse(fieldId).success) return fail(NOT_SAVED_MESSAGE)
  if (!parsed.success) return fail(CHECK, fieldErrorsOf(parsed.error.issues))
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { label, type, choices } = parsed.data
  const { error } = await db.rpc('update_field', {
    p_field_id: fieldId,
    p_label: label,
    p_type: type,
    p_choices: type === 'choice' ? choices : [],
  })
  if (error) return fieldFailure('update_field', error)
  refresh()
  return ok(null)
}

/** Hides a field when measuring. Saved measurements keep their values. */
export async function archiveFieldAction(fieldId: string): Promise<ActionResult<null>> {
  return setArchived('measurement_fields', fieldId, true)
}

export async function restoreFieldAction(fieldId: string): Promise<ActionResult<null>> {
  return setArchived('measurement_fields', fieldId, false)
}

/** Puts a garment's fields in use in this order (archived ones stay after them). */
export async function reorderFieldsAction(garmentId: string, ids: string[]): Promise<ActionResult<null>> {
  const parsed = idList.safeParse(ids)
  if (!uuid.safeParse(garmentId).success || !parsed.success) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { error } = await db.rpc('reorder_fields', { p_garment_type_id: garmentId, p_ids: parsed.data })
  if (error) return notSaved('reorder_fields', error)
  refresh()
  return ok(null)
}

const pricingModeSchema = z.enum(PRICING_MODES)

/** How new orders are priced: each item has a rate, or the whole order has one amount. Saved orders keep theirs. */
export async function setPricingModeAction(mode: PricingMode): Promise<ActionResult<null>> {
  const parsed = pricingModeSchema.safeParse(mode)
  if (!parsed.success) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  const { data, error } = await db.attempt(
    'update public.shop_settings set pricing_mode = $1, updated_at = now() where id = 1 returning id',
    [parsed.data],
  )
  if (error || data.length === 0) return notSaved('set pricing_mode', error)
  refresh()
  return ok(null)
}

const toggleSchema = z.enum(['print_enabled', 'share_enabled'])

/** Turns the Print or Share slip button on or off for every order. */
export async function setToggleAction(key: 'print_enabled' | 'share_enabled', on: boolean): Promise<ActionResult<null>> {
  const parsedKey = toggleSchema.safeParse(key)
  if (!parsedKey.success || typeof on !== 'boolean') return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  // The column name comes from the two-value schema above, never from the visitor.
  const { data, error } = await db.attempt(
    `update public.shop_settings set ${parsedKey.data} = $1, updated_at = now() where id = 1 returning id`,
    [on],
  )
  if (error || data.length === 0) return notSaved(`set ${parsedKey.data}`, error)
  refresh()
  return ok(null)
}

/** The paper every slip prints on: A5, or the thermal printer's roll. */
export async function setSlipPaperAction(paper: SlipPaper): Promise<ActionResult<null>> {
  return saveChoice('slip_paper', z.enum(SLIP_PAPERS).safeParse(paper).data)
}

/** How large the text is on a thermal roll. */
export async function setSlipTextSizeAction(size: SlipTextSize): Promise<ActionResult<null>> {
  return saveChoice('slip_text_size', z.enum(SLIP_TEXT_SIZES).safeParse(size).data)
}

/** How new orders are typed: the detailed three steps, or one measurement sheet and then quantity and payment. */
export async function setOrderFlowAction(flow: OrderFlow): Promise<ActionResult<null>> {
  return saveChoice('order_flow', z.enum(ORDER_FLOWS).safeParse(flow).data)
}

/** `choice` is undefined when it was not one of the values the setting takes. */
async function saveChoice(column: 'slip_paper' | 'slip_text_size' | 'order_flow', choice: string | undefined): Promise<ActionResult<null>> {
  if (choice === undefined) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  // `column` is one of the names in the type above, never from the visitor.
  const { data, error } = await db.attempt(
    `update public.shop_settings set ${column} = $1, updated_at = now() where id = 1 returning id`,
    [choice],
  )
  if (error || data.length === 0) return notSaved(`set ${column}`, error)
  refresh()
  return ok(null)
}

/**
 * Archives or restores a garment or a field. Restoring fails when one in use has
 * taken the name (or label) meanwhile: the unique index allows one in use per name.
 */
async function setArchived(
  table: 'garment_types' | 'measurement_fields',
  id: string,
  archived: boolean,
): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success) return fail(NOT_SAVED_MESSAGE)
  const db = await signedIn()
  if (!db) return fail(LOGGED_OUT_MESSAGE)

  // `table` is one of the two names in the type above, never from the visitor.
  const { data, error } = await db.attempt(
    `update public.${table} set archived_at = ${archived ? 'now()' : 'null'} where id = $1 returning id`,
    [id],
  )
  if (isDuplicate(error)) {
    return fail(table === 'garment_types' ? SETTINGS_MESSAGES.restoreGarmentTaken : SETTINGS_MESSAGES.restoreFieldTaken)
  }
  if (error || data.length === 0) return notSaved(`${archived ? 'archive' : 'restore'} ${table}`, error)
  refresh()
  return ok(null)
}
