'use client'

import { useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { NOT_SAVED_MESSAGE, type ActionResult } from '@/lib/action-result'

/**
 * A list moved with ↑ ↓ buttons. A move shows at once and is saved as the whole new order.
 * Saves run one after another in the order of the taps, so quick taps end in the last order
 * tapped; when one fails, the list goes back to what is saved.
 */
export function useReorder<T extends { id: string }>(items: T[], save: (ids: string[]) => Promise<ActionResult<null>>) {
  const [order, setOrder] = useOptimistic(items)
  const [, startTransition] = useTransition()
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function move(index: number, delta: -1 | 1) {
    const target = index + delta
    if (target < 0 || target >= order.length) return
    const next = [...order]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    const ids = next.map((entry) => entry.id)

    startTransition(async () => {
      setOrder(next)
      const run = queue.current.then(() => save(ids).catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return { order, move }
}
