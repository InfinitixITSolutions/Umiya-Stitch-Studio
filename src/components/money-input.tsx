'use client'

import { useId, useState, type ComponentProps } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toAsciiDigits } from '@/lib/digits'
import { paiseToInput, rupeesToPaise } from '@/lib/money'
import { cn } from '@/lib/utils'

/** Up to ₹99,99,999 with at most 2 decimals: keeps every amount inside the database's integer paise. */
const AMOUNT_TEXT = /^\d{0,7}(\.\d{0,2})?$/

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  label: string
  valuePaise: number | null
  /** Called on every key with the amount in paise, or null when the field is empty. */
  onChange: (paise: number | null) => void
  error?: string
}

/** A rupee amount. Keys that cannot be part of an amount are ignored. */
export function MoneyInput({ label, valuePaise, onChange, error, id, className, ...inputProps }: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const messageId = `${inputId}-message`
  const [text, setText] = useState(() => paiseToInput(valuePaise))
  const [shownPaise, setShownPaise] = useState(valuePaise)

  // The form set a different amount (for example "pay the full balance" or a reset after saving):
  // show it, unless the text already says that amount ("12." and "12" are both ₹12).
  if (valuePaise !== shownPaise) {
    setShownPaise(valuePaise)
    if (valuePaise !== rupeesToPaise(text)) setText(paiseToInput(valuePaise))
  }

  function change(raw: string) {
    const next = toAsciiDigits(raw).replace(/[₹,\s]/g, '')
    if (!AMOUNT_TEXT.test(next)) return
    setText(next)
    onChange(rupeesToPaise(next))
  }

  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={inputId} className="text-base">
        {label}
      </Label>
      <div className="relative">
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-lg text-muted-foreground">
          ₹
        </span>
        <Input
          {...inputProps}
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => change(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? messageId : undefined}
          className="pl-8 text-lg font-medium tabular-nums"
        />
      </div>
      {error && (
        <p id={messageId} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
