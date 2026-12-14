'use client'

import { useId, useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import type { PricingMode } from '@/lib/order-schema'
import { setPricingModeAction } from './actions'

/**
 * Whether a new order is priced as one total, typed on its last step, instead of a rate on each item.
 * Orders already saved keep the way they were priced.
 */
export function PricingSwitch({ pricing }: { pricing: PricingMode }) {
  const id = useId()
  const [mode, setMode] = useOptimistic(pricing)
  const [, startTransition] = useTransition()
  // Saves run in the order of the taps, so the last tap is what stays saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function change(oneTotal: boolean) {
    const next: PricingMode = oneTotal ? 'total' : 'item'
    startTransition(async () => {
      setMode(next)
      const run = queue.current.then(() => setPricingModeAction(next).catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <Label htmlFor={id} className="text-base">
          One total per order
        </Label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          New orders get one amount on the last step, with no rate on each item. Saved orders stay as they are.
        </p>
      </div>
      <Switch id={id} size="lg" checked={mode === 'total'} onCheckedChange={change} aria-describedby={`${id}-hint`} />
    </div>
  )
}
