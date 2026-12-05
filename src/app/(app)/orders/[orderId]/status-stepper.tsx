'use client'

import { CheckIcon, Loader2Icon } from 'lucide-react'
import { useId, useOptimistic, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatDay } from '@/lib/dates'
import { formatRupees } from '@/lib/money'
import { saveErrorMessage } from '@/lib/order-schema'
import { STATUS_LABEL, STATUS_STEPS, type StatusStep } from '@/lib/order-status'
import { cn } from '@/lib/utils'
import { setStatusAction } from '../actions'

type Props = {
  orderId: string
  slipNo: number
  status: StatusStep
  /** What is still to be paid: said when the order is delivered, so it is not forgotten. */
  duePaise: number
  /** No rates are set: delivering asks first, because a delivered order cannot be edited. */
  unpriced: boolean
  /** The shop day the last piece went, once the order is delivered. */
  deliveredOn: string | null
}

/**
 * Booked → Ready → Delivered as three big segments. Tapping a later one moves the order on;
 * tapping an earlier one moves it back, after asking when that undoes a delivery.
 */
export function StatusStepper({ orderId, slipNo, status, duePaise, unpriced, deliveredOn }: Props) {
  const hintId = useId()
  const [shown, setShown] = useOptimistic(status)
  const [pending, startTransition] = useTransition()
  const [undo, setUndo] = useState<{ open: boolean; to: StatusStep }>({ open: false, to: 'ready' })
  const [askPrice, setAskPrice] = useState(false)
  const shownIndex = STATUS_STEPS.indexOf(shown)

  function move(to: StatusStep) {
    // The database goes back one step at a time: Delivered → Booked passes through Ready.
    const steps: StatusStep[] = shown === 'delivered' && to === 'booked' ? ['ready', 'booked'] : [to]
    startTransition(async () => {
      setShown(to)
      for (const step of steps) {
        const result = await setStatusAction(orderId, step).catch(() => null)
        if (!result?.ok) {
          toast.error(result ? saveErrorMessage(result.error) : NOT_SAVED_MESSAGE)
          return
        }
      }
      if (to === 'delivered') {
        toast.success(duePaise > 0 ? `Slip #${slipNo} delivered. ${formatRupees(duePaise)} is still due.` : `Slip #${slipNo} delivered`)
      }
    })
  }

  function tap(step: StatusStep) {
    if (step === shown) return
    // Undoing a delivery reopens the order and clears every piece's delivery: ask first.
    if (shown === 'delivered') setUndo({ open: true, to: step })
    else if (step === 'delivered' && unpriced) setAskPrice(true)
    else move(step)
  }

  const hint =
    shown === 'booked'
      ? 'Tap Ready when it is stitched.'
      : shown === 'ready'
        ? 'Tap Delivered when the customer collects it.'
        : `${deliveredOn ? `Delivered on ${formatDay(deliveredOn)}.` : 'Delivered.'} Tap Ready to undo.`

  return (
    <div className="grid gap-1.5">
      <div role="group" aria-label="Status" aria-describedby={hintId} className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
        {STATUS_STEPS.map((step, index) => {
          const current = index === shownIndex
          const done = index < shownIndex
          return (
            <button
              key={step}
              type="button"
              aria-pressed={current}
              disabled={pending}
              onClick={() => tap(step)}
              className={cn(
                'flex h-14 items-center justify-center gap-1.5 rounded-xl px-1 text-base font-semibold transition-colors',
                current && 'bg-primary text-primary-foreground shadow-sm',
                done && 'bg-background text-foreground',
                !current && !done && 'text-muted-foreground active:bg-background/60',
              )}
            >
              {current && pending ? (
                <Loader2Icon aria-hidden className="size-4 shrink-0 animate-spin" />
              ) : (
                (current || done) && <CheckIcon aria-hidden className="size-4 shrink-0" />
              )}
              {STATUS_LABEL[step]}
            </button>
          )
        })}
      </div>
      <p id={hintId} className="px-1 text-sm text-muted-foreground">
        {hint}
      </p>

      <ConfirmSheet
        open={undo.open}
        onOpenChange={(open) => setUndo((current) => ({ ...current, open }))}
        title="Undo delivery?"
        message={`Slip #${slipNo} goes back to ${STATUS_LABEL[undo.to]} and can be edited again. Every piece is marked not delivered.`}
        confirmLabel="Undo delivery"
        cancelLabel="Keep delivered"
        onConfirm={() => {
          setUndo((current) => ({ ...current, open: false }))
          move(undo.to)
        }}
      />

      <ConfirmSheet
        open={askPrice}
        onOpenChange={setAskPrice}
        title="Deliver without an amount?"
        message="No amount is set on this order, and a delivered order cannot be edited, so the price could not be added afterwards."
        confirmLabel="Deliver anyway"
        cancelLabel="Not yet"
        onConfirm={() => {
          setAskPrice(false)
          move('delivered')
        }}
      />
    </div>
  )
}
