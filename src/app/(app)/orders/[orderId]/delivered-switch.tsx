'use client'

import { useId, useOptimistic, useTransition } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatShortDate, shopDateOf } from '@/lib/dates'
import { saveErrorMessage } from '@/lib/order-schema'
import { markItemDeliveredAction } from '../actions'

/** "Delivered" for one piece, for when the shirt goes before the pant. The last piece delivers the order. */
export function DeliveredSwitch({ itemId, deliveredAt }: { itemId: string; deliveredAt: string | null }) {
  const id = useId()
  const [delivered, setDelivered] = useOptimistic(deliveredAt !== null)
  // Not disabled while saving: quick taps queue up, and the switch shows the last one.
  const [, startTransition] = useTransition()
  const day = delivered && deliveredAt ? formatShortDate(shopDateOf(deliveredAt)) : null

  function change(next: boolean) {
    startTransition(async () => {
      setDelivered(next)
      const result = await markItemDeliveredAction(itemId, next).catch(() => null)
      if (!result?.ok) toast.error(result ? saveErrorMessage(result.error) : NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="flex items-center gap-3 border-t pt-1">
      {/* The whole row is the label, so it is an easy target. */}
      <Label htmlFor={id} className="min-h-11 flex-1 text-base">
        Delivered
      </Label>
      {day && (
        <span id={`${id}-day`} className="text-sm text-muted-foreground">
          {day}
        </span>
      )}
      <Switch
        id={id}
        size="lg"
        checked={delivered}
        onCheckedChange={change}
        aria-describedby={day ? `${id}-day` : undefined}
      />
    </div>
  )
}
