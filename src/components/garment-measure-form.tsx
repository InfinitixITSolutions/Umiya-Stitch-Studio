'use client'

import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { MEASURE_ERROR, MeasureInput } from '@/components/measure-input'
import { SubmitButton } from '@/components/submit-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fromFormText, toFormText, type FieldDef, type StoredValue, type StoredValues } from '@/lib/measurement-values'
import { cn } from '@/lib/utils'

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

/**
 * Measurements for one garment, fields in the shop's order: numbers in shop notation,
 * text, or a choice of chips. The keypad's Next/Enter key moves to the next field.
 */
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
  const baseId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.id, toFormText(field.type, initial[field.id])])),
  )
  const [triedToSave, setTriedToSave] = useState(false)
  const [nothingEntered, setNothingEntered] = useState(false)

  const inputId = (field: FieldDef) => `${baseId}-${field.id}`
  const textOf = (field: FieldDef) => texts[field.id] ?? ''
  const isInvalid = (field: FieldDef) => !fromFormText(field.type, textOf(field)).ok

  function setText(field: FieldDef, text: string) {
    setTexts((current) => ({ ...current, [field.id]: text }))
    setNothingEntered(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTriedToSave(true)
    const values: Record<string, StoredValue> = {}
    for (const field of fields) {
      const read = fromFormText(field.type, textOf(field))
      if (!read.ok) {
        document.getElementById(inputId(field))?.focus()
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

  // Enter (the keypad's Next key) goes to the next field; it never saves half-filled measurements.
  function nextFieldOnEnter(event: KeyboardEvent<HTMLFormElement>) {
    const target = event.target
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(target instanceof HTMLInputElement)) return
    event.preventDefault()
    const inputs = Array.from(formRef.current?.querySelectorAll<HTMLInputElement>('input[data-measure-field]') ?? [])
    const next = inputs[inputs.indexOf(target) + 1]
    if (next) next.focus()
    else target.blur()
  }

  const lastInputField = fields.findLast((field) => field.type !== 'choice')

  return (
    <form ref={formRef} noValidate onSubmit={submit} onKeyDown={nextFieldOnEnter} className="flex flex-1 flex-col">
      <div className="grid gap-5 px-4 py-5">
        {fields.map((field) => {
          const enterKeyHint = field === lastInputField ? 'done' : 'next'
          const serverError = fieldErrors?.[field.id]

          if (field.type === 'number') {
            return (
              <MeasureInput
                key={field.id}
                id={inputId(field)}
                data-measure-field=""
                enterKeyHint={enterKeyHint}
                label={field.label}
                value={textOf(field)}
                onChange={(text) => setText(field, text)}
                error={serverError ?? (triedToSave && isInvalid(field) ? MEASURE_ERROR : undefined)}
              />
            )
          }

          if (field.type === 'text') {
            return (
              <div key={field.id} className="grid gap-1.5">
                <Label htmlFor={inputId(field)} className="text-base">
                  {field.label}
                </Label>
                <Input
                  id={inputId(field)}
                  data-measure-field=""
                  enterKeyHint={enterKeyHint}
                  autoComplete="off"
                  maxLength={200}
                  value={textOf(field)}
                  onChange={(event) => setText(field, event.target.value)}
                  aria-invalid={serverError ? true : undefined}
                  className="text-lg"
                />
                {serverError && <p className="text-sm font-medium text-destructive">{serverError}</p>}
              </div>
            )
          }

          // A value saved before the choice was renamed in Settings stays visible and selectable.
          const current = textOf(field)
          const choices = [...(field.choices ?? [])]
          if (current && !choices.includes(current)) choices.push(current)
          return (
            <div key={field.id} role="group" aria-labelledby={`${inputId(field)}-label`} className="grid gap-2">
              <p id={`${inputId(field)}-label`} className="text-base font-medium">
                {field.label}
              </p>
              <div className="flex flex-wrap gap-2">
                {choices.map((choice) => {
                  const on = current === choice
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setText(field, on ? '' : choice)}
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
