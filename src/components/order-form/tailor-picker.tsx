'use client'

import { useEffect, useRef } from 'react'
import { ChoiceChip } from '@/components/choice-chip'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MAX_TAILOR_NAME } from '@/lib/order-schema'

export type OrderTailor = { id: string; name: string }

type Props = {
  formId: string
  /** The shop's tailors (Settings). */
  tailors: OrderTailor[]
  /** The tailor picked from the list. */
  tailorId: string | null
  /** A one-off name typed under "Other": null while Other is not picked. It is kept on the order only, never added to the list. */
  other: string | null
  error?: string
  onChange: (patch: { tailorId: string | null; tailorOther: string | null }) => void
}

/**
 * Who stitches the order: one of the shop's tailors, or a name typed just for this order, or nobody yet.
 * Tapping the picked chip again takes the choice back.
 */
export function TailorPicker({ formId, tailors, tailorId, other, error, onChange }: Props) {
  const inputId = `${formId}-tailor`
  const labelId = `${formId}-tailor-label`
  const inputRef = useRef<HTMLInputElement>(null)
  /** Other was just tapped: its box takes the focus once it is on the screen. */
  const focusBox = useRef(false)

  useEffect(() => {
    if (focusBox.current) {
      focusBox.current = false
      inputRef.current?.focus()
    }
  })

  const nameBox = (label: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={inputId} className="text-base">
        {label}
      </Label>
      <Input
        ref={inputRef}
        id={inputId}
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={MAX_TAILOR_NAME}
        placeholder="e.g. a tailor who is not in your list"
        value={other ?? ''}
        onChange={(event) => onChange({ tailorId: null, tailorOther: event.target.value })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className="text-lg"
      />
      {error && (
        <p id={`${inputId}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )

  // Nobody in the list yet: just the name box.
  if (tailors.length === 0) return nameBox('Tailor name (optional)')

  return (
    <div className="grid gap-2">
      <p id={labelId} className="text-base font-medium">
        Tailor <span className="font-normal text-muted-foreground">(optional)</span>
      </p>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {tailors.map((tailor) => {
          const picked = other === null && tailorId === tailor.id
          return (
            <ChoiceChip
              key={tailor.id}
              pressed={picked}
              onClick={() => onChange({ tailorId: picked ? null : tailor.id, tailorOther: null })}
            >
              {tailor.name}
            </ChoiceChip>
          )
        })}
        <ChoiceChip
          pressed={other !== null}
          onClick={() => {
            if (other === null) focusBox.current = true
            onChange({ tailorId: null, tailorOther: other === null ? '' : null })
          }}
        >
          Other
        </ChoiceChip>
      </div>
      {other !== null && nameBox('Tailor name')}
    </div>
  )
}
