'use client'

import { useRef, useState } from 'react'
import { MeasureInput, MEASURE_ERROR } from '@/components/measure-input'
import { SubmitButton } from '@/components/submit-button'
import { fromFieldText, toFieldText, type FieldDef, type MeasureValues } from '@/lib/garments'
import { cn } from '@/lib/utils'

type Props = {
  fields: FieldDef[]
  initial: Record<string, unknown>
  /** Standalone page: shows a "Save measurements" button. */
  onSubmit?: (values: MeasureValues) => void
  /** Inside the order form: live values (valid filled fields only) and whether all fields are valid. */
  onChange?: (values: MeasureValues, valid: boolean) => void
  pending?: boolean
  submitLabel?: string
}

function collect(fields: FieldDef[], texts: Record<string, string>) {
  const values: MeasureValues = {}
  const invalid = new Set<string>()
  for (const f of fields) {
    const r = fromFieldText(f, texts[f.id] ?? '')
    if (!r.ok) invalid.add(f.id)
    else if (r.value) values[f.id] = r.value
  }
  return { values, invalid }
}

export function GarmentMeasureForm({ fields, initial, onSubmit, onChange, pending = false, submitLabel = 'Save measurements' }: Props) {
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.id, toFieldText(f, initial[f.id])])),
  )
  const [showErrors, setShowErrors] = useState(false)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const { invalid } = collect(fields, texts)

  const update = (id: string, text: string) => {
    const next = { ...texts, [id]: text }
    setTexts(next)
    if (onChange) {
      const r = collect(fields, next)
      onChange(r.values, r.invalid.size === 0)
    }
  }
  const focusNext = (index: number) => inputs.current.slice(index + 1).find(Boolean)?.focus()

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const r = collect(fields, texts)
        if (r.invalid.size > 0) return setShowErrors(true)
        onSubmit?.(r.values)
      }}
    >
      {fields.map((f, index) => {
        const ref = (el: HTMLInputElement | null) => {
          inputs.current[index] = el
        }
        if (f.type === 'number')
          return (
            <MeasureInput
              key={f.id}
              label={f.label}
              value={texts[f.id] ?? ''}
              onChange={(t) => update(f.id, t)}
              error={showErrors && invalid.has(f.id) ? MEASURE_ERROR : undefined}
              inputRef={ref}
              onEnter={() => focusNext(index)}
              enterKeyHint={index === fields.length - 1 ? 'done' : 'next'}
            />
          )
        if (f.type === 'text')
          return (
            <div key={f.id} className="flex items-center gap-3">
              <label htmlFor={`fld-${f.id}`} className="w-28 shrink-0 text-base font-medium">
                {f.label}
              </label>
              <input
                id={`fld-${f.id}`}
                ref={ref}
                value={texts[f.id] ?? ''}
                enterKeyHint="next"
                className="h-12 min-w-0 flex-1 rounded-lg border bg-background px-3 text-base outline-none focus:ring-2 focus:ring-slate-700"
                onChange={(e) => update(f.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    focusNext(index)
                  }
                }}
              />
            </div>
          )
        return (
          <div key={f.id} className="space-y-2">
            <p className="text-base font-medium">{f.label}</p>
            <div className="flex flex-wrap gap-2">
              {choiceChips(f.choices, texts[f.id]).map(({ choice, old }) => {
                const selected = texts[f.id] === choice
                return (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={selected}
                    className={cn(
                      'h-11 rounded-full border px-4 text-base font-medium',
                      selected ? 'border-slate-800 bg-slate-800 text-white' : 'bg-background',
                    )}
                    onClick={() => update(f.id, selected ? '' : choice)}
                  >
                    {old ? `${choice} (old)` : choice}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      {onSubmit && (
        <div className="sticky bottom-20 pt-2">
          <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
        </div>
      )}
    </form>
  )
}

/** The field's options, plus the saved value if Settings has since removed it, so it stays visible and clearable. */
function choiceChips(choices: string[] | null, current: string | undefined) {
  const chips = (choices ?? []).map((choice) => ({ choice, old: false }))
  if (current && !(choices ?? []).includes(current)) chips.push({ choice: current, old: true })
  return chips
}
