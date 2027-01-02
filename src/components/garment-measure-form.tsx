'use client'

import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { MEASURE_ERROR, MeasureInput } from '@/components/measure-input'
import { SubmitButton } from '@/components/submit-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fromFormText, toFormText, type FieldDef, type StoredValue, type StoredValues } from '@/lib/measurement-values'
import { cn } from '@/lib/utils'

/** The id of a field's input inside MeasureFields, to move focus to it. */
export function measureFieldId(idPrefix: string, fieldId: string): string {
  return `${idPrefix}-${fieldId}`
}

type MeasureFieldsProps = {
  fields: FieldDef[]
  /** The text of each field, by field id. */
  texts: Record<string, string>
  onChange: (fieldId: string, text: string) => void
  /** Show the shop-notation message under numbers that cannot be read (after a save was tried). */
  showInvalid: boolean
  /** Messages from the server, by field id. */
  fieldErrors?: Record<string, string>
  /** Inputs get the id `${idPrefix}-${field id}`. */
  idPrefix: string
  /** One garment among several on a page: rows with the label on the left. The page handles Next/Enter. */
  compact?: boolean
}

/** The keypad's Next/Enter goes to the next measurement inside the element this is on; it never saves. */
export function focusNextMeasureField(event: KeyboardEvent<HTMLElement>) {
  const target = event.target
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(target instanceof HTMLInputElement)) return
  event.preventDefault()
  const inputs = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>('input[data-measure-field]'))
  const next = inputs[inputs.indexOf(target) + 1]
  if (next) next.focus()
  else target.blur()
}

/**
 * The fields of one garment in the shop's order: numbers in shop notation, text, or a
 * choice of chips. The keypad's Next/Enter key moves to the next field; it never saves
 * half-filled measurements.
 */
export function MeasureFields({ fields, texts, onChange, showInvalid, fieldErrors, idPrefix, compact = false }: MeasureFieldsProps) {
  const lastInputField = fields.findLast((field) => field.type !== 'choice')

  return (
    <div className={cn('grid', compact ? 'gap-2' : 'gap-5')} onKeyDown={compact ? undefined : focusNextMeasureField}>
      {fields.map((field) => {
        const id = measureFieldId(idPrefix, field.id)
        const text = texts[field.id] ?? ''
        const enterKeyHint = !compact && field === lastInputField ? 'done' : 'next'
        const serverError = fieldErrors?.[field.id]

        if (field.type === 'number') {
          const invalid = !fromFormText(field.type, text).ok
          return (
            <MeasureInput
              key={field.id}
              id={id}
              data-measure-field=""
              inline={compact}
              enterKeyHint={enterKeyHint}
              label={field.label}
              value={text}
              onChange={(next) => onChange(field.id, next)}
              error={serverError ?? (showInvalid && invalid ? MEASURE_ERROR : undefined)}
            />
          )
        }

        if (field.type === 'text') {
          return (
            <div key={field.id} className={cn('grid gap-1.5', compact && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3')}>
              <Label htmlFor={id} className="text-base">
                {field.label}
              </Label>
              <Input
                id={id}
                data-measure-field=""
                enterKeyHint={enterKeyHint}
                autoComplete="off"
                maxLength={200}
                value={text}
                onChange={(event) => onChange(field.id, event.target.value)}
                aria-invalid={serverError ? true : undefined}
                className="text-lg"
              />
              {serverError && (
                <p className={cn('text-sm font-medium text-destructive', compact && 'col-span-full text-right')}>{serverError}</p>
              )}
            </div>
          )
        }

        // A value saved before the choice was renamed in Settings stays visible and selectable.
        const choices = [...(field.choices ?? [])]
        if (text && !choices.includes(text)) choices.push(text)
        return (
          <div key={field.id} role="group" aria-labelledby={`${id}-label`} className="grid gap-2">
            <p id={`${id}-label`} className="text-base font-medium">
              {field.label}
            </p>
            <div className="flex flex-wrap gap-2">
              {choices.map((choice) => {
                const on = text === choice
                return (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange(field.id, on ? '' : choice)}
                    className={cn(
                      'h-11 rounded-full border px-4 text-base font-medium transition-colors',
                      on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background active:bg-muted',
                    )}
                  >
                    {choice}
                  </button>
                )
              })}
            </div>
            {serverError && <p className="text-sm font-medium text-destructive">{serverError}</p>}
          </div>
        )
      })}
    </div>
  )
}

type Props = {
  fields: FieldDef[]
  /** The current set, keyed by field id. */
  initial: StoredValues
  /** Only filled fields, in the stored shape. */
  onSubmit: (values: Record<string, StoredValue>) => void
  pending?: boolean
  submitLabel?: string
  /** Messages from the server, by field id. */
  fieldErrors?: Record<string, string>
  formError?: string | null
  /** Shown under the fields, above the Save bar (e.g. the history). */
  children?: ReactNode
}

/** Measurements for one garment, saved on their own (not with an order). */
export function GarmentMeasureForm({
  fields,
  initial,
  onSubmit,
  pending = false,
  submitLabel = 'Save measurements',
  fieldErrors,
  formError,
  children,
}: Props) {
  const idPrefix = useId()
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.id, toFormText(field.type, initial[field.id])])),
  )
  const [triedToSave, setTriedToSave] = useState(false)
  const [nothingEntered, setNothingEntered] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTriedToSave(true)
    const values: Record<string, StoredValue> = {}
    for (const field of fields) {
      const read = fromFormText(field.type, texts[field.id] ?? '')
      if (!read.ok) {
        document.getElementById(measureFieldId(idPrefix, field.id))?.focus()
        return
      }
      if (read.value) values[field.id] = read.value
    }
    if (Object.keys(values).length === 0) {
      setNothingEntered(true)
      return
    }
    onSubmit(values)
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-1 flex-col">
      <div className="grid gap-5 px-4 py-5">
        <MeasureFields
          fields={fields}
          texts={texts}
          onChange={(fieldId, text) => {
            setTexts((current) => ({ ...current, [fieldId]: text }))
            setNothingEntered(false)
          }}
          showInvalid={triedToSave}
          fieldErrors={fieldErrors}
          idPrefix={idPrefix}
        />

        {(nothingEntered || formError) && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 font-medium text-destructive">
            {nothingEntered ? 'Enter at least one measurement.' : formError}
          </p>
        )}
      </div>

      {children}

      <div className="sticky bottom-0 mt-auto border-t bg-background/95 px-4 pt-3 pb-safe backdrop-blur">
        <SubmitButton size="lg" className="w-full" pending={pending} pendingText="Saving…">
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  )
}
