'use client'

import { useId, useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { NOT_SAVED_MESSAGE, type ActionResult } from '@/lib/action-result'
import {
  SLIP_PAPER_LABEL,
  SLIP_PAPERS,
  SLIP_TEXT_SIZE_LABEL,
  SLIP_TEXT_SIZES,
  type SlipPaper,
  type SlipTextSize,
} from '@/lib/slip-paper'
import { cn } from '@/lib/utils'
import { setSlipPaperAction, setSlipTextSizeAction } from './actions'

/** The paper the slip prints on and, for a thermal printer's roll, how large the text is. */
export function SlipPaperPicker({ paper, textSize }: { paper: SlipPaper; textSize: SlipTextSize }) {
  const [shownPaper, setShownPaper] = useOptimistic(paper)
  const [shownSize, setShownSize] = useOptimistic(textSize)
  const [, startTransition] = useTransition()
  // Saves run in the order of the taps, so the last tap is what stays saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function save(show: () => void, action: () => Promise<ActionResult<null>>) {
    startTransition(async () => {
      show()
      const run = queue.current.then(() => action().catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="divide-y rounded-xl border bg-card">
      <Choice
        label="Paper"
        hint="80 mm (3 inch) and 58 mm (2 inch) are thermal printer rolls."
        options={SLIP_PAPERS}
        labels={SLIP_PAPER_LABEL}
        picked={shownPaper}
        onPick={(next) => save(() => setShownPaper(next), () => setSlipPaperAction(next))}
      />
      {shownPaper !== 'a5' && (
        <Choice
          label="Text size"
          hint="Larger text makes a longer slip."
          options={SLIP_TEXT_SIZES}
          labels={SLIP_TEXT_SIZE_LABEL}
          picked={shownSize}
          onPick={(next) => save(() => setShownSize(next), () => setSlipTextSizeAction(next))}
        />
      )}
    </div>
  )
}

type ChoiceProps<T extends string> = {
  label: string
  hint: string
  options: readonly T[]
  labels: Record<T, string>
  picked: T
  onPick: (next: T) => void
}

function Choice<T extends string>({ label, hint, options, labels, picked, onPick }: ChoiceProps<T>) {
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
