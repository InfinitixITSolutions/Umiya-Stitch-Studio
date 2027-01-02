'use client'

import { useId, useRef, useState, type ComponentProps, type FocusEvent } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { applyChip, FRACTION_CHIPS, formatMeasure, parseMeasure, type Chip } from '@/lib/measure'
import { cn } from '@/lib/utils'

export const MEASURE_ERROR = 'Use a number like 39, 39.25, 39.5 or 39.75'

const CHIPS: readonly Chip[] = [...FRACTION_CHIPS, '+']
const CHIP_FRACTION: Record<Chip, number> = { '.25': 0.25, '.5': 0.5, '.75': 0.75, '+': 0 }

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  label: string
  /** What is typed, in shop notation: "39.5+". Empty means not measured. */
  value: string
  onChange: (next: string) => void
  /** A message from the server for this field; shown instead of the local check. */
  error?: string
  /** The label on the left and the box on the right, for a page with many measurements. */
  inline?: boolean
}

/**
 * A measurement field. The phone shows its number keypad, and while the field is
 * focused a row of .25 .5 .75 + chips sits under it (the keypad has no + key).
 * Leaving the field checks the value and rewrites it in shop notation (40.50 → 40.5).
 */
export function MeasureInput({ label, value, onChange, error, inline = false, id, className, onBlur, ...inputProps }: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const messageId = `${inputId}-message`
  const wrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [touched, setTouched] = useState(false)

  const parsed = parseMeasure(value)
  const invalid = value.trim() !== '' && parsed === null
  const message = error ?? (touched && invalid ? MEASURE_ERROR : undefined)

  function leave(event: FocusEvent<HTMLDivElement>) {
    // Moving between the field and its own chips is not leaving.
    if (wrapperRef.current?.contains(event.relatedTarget as Node | null)) return
    setFocused(false)
    setTouched(true)
    if (parsed) {
      const tidy = formatMeasure(parsed)
      if (tidy !== value) onChange(tidy)
    }
  }

  function pressChip(chip: Chip) {
    const next = applyChip(value, chip)
    if (next !== value) onChange(next)
    inputRef.current?.focus()
  }

  function isOn(chip: Chip) {
    if (!parsed) return false
    return chip === '+' ? parsed.loose : parsed.v % 1 === CHIP_FRACTION[chip]
  }

  return (
    <div
      ref={wrapperRef}
      className={cn('grid gap-1.5', inline && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3', className)}
      onFocus={() => setFocused(true)}
      onBlur={leave}
    >
      <Label htmlFor={inputId} className="text-base">
        {label}
      </Label>
      <Input
        {...inputProps}
        ref={inputRef}
        id={inputId}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className="text-lg font-medium tabular-nums"
      />
      {focused && (
        <div className={cn('flex gap-2', inline && 'col-span-full justify-end')}>
          {CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              // Out of the Tab order, and the press keeps focus (and the keypad) on the field.
              tabIndex={-1}
              aria-pressed={isOn(chip)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pressChip(chip)}
              className="h-11 min-w-14 rounded-lg border border-input bg-background px-3 text-lg font-semibold transition-colors active:bg-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {chip}
            </button>
          ))}
        </div>
      )}
      {message && (
        <p id={messageId} className={cn('text-sm font-medium text-destructive', inline && 'col-span-full text-right')}>
          {message}
        </p>
      )}
    </div>
  )
}
