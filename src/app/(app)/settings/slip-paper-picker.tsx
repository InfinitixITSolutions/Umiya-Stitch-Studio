'use client'

import { useOptimistic, useRef, useTransition } from 'react'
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
import { setSlipPaperAction, setSlipTextSizeAction } from './actions'
import { ChoiceRow } from './choice-row'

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
      <ChoiceRow
        label="Paper"
        hint="80 mm (3 inch) and 58 mm (2 inch) are thermal printer rolls."
        options={SLIP_PAPERS}
        labels={SLIP_PAPER_LABEL}
        picked={shownPaper}
        onPick={(next) => save(() => setShownPaper(next), () => setSlipPaperAction(next))}
      />
      {shownPaper !== 'a5' && (
        <ChoiceRow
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
