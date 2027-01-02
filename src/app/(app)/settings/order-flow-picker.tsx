'use client'

import { useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { ORDER_FLOWS, type OrderFlow } from '@/lib/order-schema'
import { setOrderFlowAction } from './actions'
import { ChoiceRow } from './choice-row'

const LABELS: Record<OrderFlow, string> = { detailed: 'Detailed', simple: 'Simple' }

/** How new orders are typed. */
export function OrderFlowPicker({ flow }: { flow: OrderFlow }) {
  const [shown, setShown] = useOptimistic(flow)
  const [, startTransition] = useTransition()
  // Saves run in the order of the taps, so the last tap is what stays saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function pick(next: OrderFlow) {
    startTransition(async () => {
      setShown(next)
      const run = queue.current.then(() => setOrderFlowAction(next).catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="rounded-xl border bg-card">
      <ChoiceRow
        label="Order flow"
        hint="Simple: all measurements on one page, then quantity and payment. Saved orders stay as they are."
        options={ORDER_FLOWS}
        labels={LABELS}
        picked={shown}
        onPick={pick}
      />
    </div>
  )
}
