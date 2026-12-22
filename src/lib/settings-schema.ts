import { z } from 'zod'
import type { FieldType } from './measurement-values'
import { MAX_TAILOR_NAME } from './order-schema'

export const FIELD_TYPES = ['number', 'text', 'choice'] as const satisfies readonly FieldType[]

export const FIELD_TYPE_LABEL: Record<FieldType, string> = { number: 'Number', text: 'Text', choice: 'Choice' }

/** Shown under the type picker. */
export const FIELD_TYPE_HINT: Record<FieldType, string> = {
  number: 'Inches, like 33.5 or 17+',
  text: 'Anything typed, like "slim fit"',
  choice: 'One of a few options, like the collar type',
}

export const MAX_CHOICES = 20

/** What the settings forms say next to a field. The settings actions say these too. */
export const SETTINGS_MESSAGES = {
  shopName: 'Enter the shop name',
  shopNameLong: 'Keep the name under 80 letters',
  address: 'Keep the address under 200 letters',
  phone: 'Keep the phone under 40 letters',
  garmentName: 'Enter the garment name',
  garmentNameLong: 'Keep the name under 40 letters',
  garmentNameTaken: 'There is already a garment with this name',
  tailorName: 'Enter the tailor name',
  tailorNameLong: `Keep the name under ${MAX_TAILOR_NAME} letters`,
  tailorNameTaken: 'There is already a tailor with this name',
  label: 'Enter the label',
  labelLong: 'Keep the label under 40 letters',
  labelTaken: 'This garment already has a field with this label',
  choices: 'Add at least one option',
  choiceLong: 'Keep each option under 40 letters',
  choiceRepeated: 'This option is already in the list',
  tooManyChoices: `Up to ${MAX_CHOICES} options`,
  typeInUse: "Saved measurements use this field, so its type can't change. Archive it and add a new field instead.",
  restoreGarmentTaken: 'A garment in use has the same name. Rename one of them first.',
  restoreFieldTaken: 'A field in use has the same label. Rename one of them first.',
  slipStart: 'Enter a slip number',
  logo: 'This picture cannot be used. Choose a PNG or JPG.',
} as const

export const shopSchema = z.object({
  name: z.string().trim().min(1, SETTINGS_MESSAGES.shopName).max(80, SETTINGS_MESSAGES.shopNameLong),
  address: z.string().trim().max(200, SETTINGS_MESSAGES.address),
  phone: z.string().trim().max(40, SETTINGS_MESSAGES.phone),
})
export type ShopInput = z.infer<typeof shopSchema>

/** The logo as the app saves it: a small PNG, JPEG or WebP picture as a data URL, or null for no logo. */
export const MAX_LOGO_CHARS = 300_000
export const logoSchema = z
  .string()
  .max(MAX_LOGO_CHARS, SETTINGS_MESSAGES.logo)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/, SETTINGS_MESSAGES.logo)
  .nullable()

export const tailorNameSchema = z
  .string()
  .trim()
  .min(1, SETTINGS_MESSAGES.tailorName)
  .max(MAX_TAILOR_NAME, SETTINGS_MESSAGES.tailorNameLong)

export const garmentNameSchema = z
  .string()
  .trim()
  .min(1, SETTINGS_MESSAGES.garmentName)
  .max(40, SETTINGS_MESSAGES.garmentNameLong)

/** A measurement field as the add and edit sheets send it. Options only count for a Choice field. */
export const fieldInputSchema = z
  .object({
    label: z.string().trim().min(1, SETTINGS_MESSAGES.label).max(40, SETTINGS_MESSAGES.labelLong),
    type: z.enum(FIELD_TYPES),
    choices: z
      .array(z.string().trim().min(1, SETTINGS_MESSAGES.choices).max(40, SETTINGS_MESSAGES.choiceLong))
      .max(MAX_CHOICES, SETTINGS_MESSAGES.tooManyChoices),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'choice' && field.choices.length === 0) {
      ctx.addIssue({ code: 'custom', message: SETTINGS_MESSAGES.choices, path: ['choices'] })
    }
  })
export type FieldInput = z.infer<typeof fieldInputSchema>

export const slipStartSchema = z
  .number({ error: SETTINGS_MESSAGES.slipStart })
  .int(SETTINGS_MESSAGES.slipStart)
  .min(1, SETTINGS_MESSAGES.slipStart)
  .max(99_999_999, SETTINGS_MESSAGES.slipStart)

/** What a field takes, in a row of the fields list: "Number", or "Choice: Chinese, Round". */
export function describeField(type: FieldType, choices: readonly string[]): string {
  return type === 'choice' && choices.length > 0 ? `${FIELD_TYPE_LABEL.choice}: ${choices.join(', ')}` : FIELD_TYPE_LABEL[type]
}

/** "No fields", "1 field", "12 fields". */
export function fieldCountLabel(count: number): string {
  if (count === 0) return 'No fields'
  return count === 1 ? '1 field' : `${count} fields`
}
