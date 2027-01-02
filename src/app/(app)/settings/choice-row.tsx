'use client'

import { useId } from 'react'
import { cn } from '@/lib/utils'

type Props<T extends string> = {
  label: string
  hint: string
  options: readonly T[]
  labels: Record<T, string>
  picked: T
  onPick: (next: T) => void
}

/** A setting with a few options side by side, one of them picked. */
export function ChoiceRow<T extends string>({ label, hint, options, labels, picked, onPick }: Props<T>) {
  const id = useId()
  return (
    <div className="grid gap-2 px-4 py-3">
      <div className="grid gap-0.5">
        <p id={id} className="text-base font-medium">
          {label}
        </p>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div role="group" aria-labelledby={id} aria-describedby={`${id}-hint`} className="flex gap-1 rounded-xl bg-muted p-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={picked === option}
            onClick={() => onPick(option)}
            className={cn(
              'h-11 flex-1 rounded-lg text-base font-medium transition-colors',
              picked === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
            )}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </div>
  )
}
