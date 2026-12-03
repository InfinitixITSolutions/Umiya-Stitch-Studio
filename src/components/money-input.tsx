'use client'

import { useId, useRef, useState } from 'react'
import { rupeesToPaise } from '@/lib/money'

type Props = {
  label: string
  valuePaise: number | null
  onChange: (paise: number | null) => void
  placeholder?: string
}

const toText = (paise: number | null) => (paise == null ? '' : String(paise / 100))

export function MoneyInput({ label, valuePaise, onChange, placeholder = '0' }: Props) {
  const id = useId()
  const [text, setText] = useState(toText(valuePaise))
  const prevProp = useRef(valuePaise)
  if (prevProp.current !== valuePaise) {
    // parent changed the value (e.g. prefilled remaining amount)
    prevProp.current = valuePaise
    if (rupeesToPaise(text) !== valuePaise) setText(toText(valuePaise))
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-base font-medium">
        {label}
      </label>
      <div className="flex h-12 items-center rounded-lg border bg-background px-3 focus-within:ring-2 focus-within:ring-slate-700">
        <span className="mr-1 text-lg text-muted-foreground">₹</span>
        <input
          id={id}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-lg tabular-nums outline-none"
          onChange={(e) => {
            setText(e.target.value)
            onChange(rupeesToPaise(e.target.value))
          }}
        />
      </div>
    </div>
  )
}
