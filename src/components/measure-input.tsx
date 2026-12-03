'use client'

import { useId, useState } from 'react'
import { applyChip, parseMeasure, type FractionChip } from '@/lib/measure'
import { cn } from '@/lib/utils'

const CHIPS: (FractionChip | '+')[] = ['¼', '½', '¾', '+']
export const MEASURE_ERROR = 'Use a whole number with ¼, ½ or ¾'

type Props = {
  label: string
  value: string
  onChange: (next: string) => void
  error?: string
  enterKeyHint?: 'next' | 'done'
  onEnter?: () => void
  inputRef?: React.Ref<HTMLInputElement>
}

/** Large measurement field; ¼ ½ ¾ + chips appear under it while it has focus. */
export function MeasureInput({ label, value, onChange, error, enterKeyHint = 'next', onEnter, inputRef }: Props) {
  const id = useId()
  const [active, setActive] = useState(false)
  const [blurredInvalid, setBlurredInvalid] = useState(false)
  const invalid = value.trim() !== '' && parseMeasure(value) === null
  const message = error ?? (blurredInvalid && invalid ? MEASURE_ERROR : undefined)

  return (
    <div
      className="space-y-1.5"
      onFocus={() => setActive(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false)
      }}
    >
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="w-28 shrink-0 text-base font-medium">
          {label}
        </label>
        <input
          id={id}
          ref={inputRef}
          value={value}
          inputMode="decimal"
          enterKeyHint={enterKeyHint}
          autoComplete="off"
          aria-invalid={message ? true : undefined}
          className={cn(
            // focus = dark grey-blue; red is reserved for errors
            'h-12 min-w-0 flex-1 rounded-lg border bg-background px-3 text-lg tabular-nums outline-none focus:ring-2 focus:ring-slate-700',
            message && 'border-destructive',
          )}
          onChange={(e) => {
            onChange(e.target.value)
            if (blurredInvalid && parseMeasure(e.target.value) !== null) setBlurredInvalid(false)
          }}
          onBlur={() => setBlurredInvalid(invalid)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault()
              onEnter()
            }
          }}
        />
      </div>
      {active && (
        <div className="flex gap-2 pl-31">
          {CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="h-11 min-w-11 flex-1 rounded-lg border bg-muted text-lg font-semibold active:bg-primary active:text-primary-foreground"
              // keep focus (and the phone keyboard) on the input
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(applyChip(value, chip))}
            >
              {chip}
            </button>
          ))}
        </div>
      )}
      {message && <p className="pl-31 text-sm text-destructive">{message}</p>}
    </div>
  )
}
