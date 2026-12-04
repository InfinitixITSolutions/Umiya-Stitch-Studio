'use client'

import { Trash2Icon } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { Button } from '@/components/ui/button'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatDay } from '@/lib/dates'
import { formatRupees } from '@/lib/money'
import { PAYMENT_METHOD_LABEL, saveErrorMessage } from '@/lib/order-schema'
import type { OrderPayment } from '@/server/orders'
import { deletePaymentAction } from '../actions'

/** The payments on an order, oldest first. Delete asks first; the database keeps a copy of what was deleted. */
export function PaymentList({ payments }: { payments: OrderPayment[] }) {
  // The payment stays set while the sheet closes, so its text does not change as it slides away.
  const [target, setTarget] = useState<OrderPayment | null>(null)
  const [open, setOpen] = useState(false)
  const [deleting, startDelete] = useTransition()

  function remove() {
    if (!target) return
    const payment = target
    startDelete(async () => {
      const result = await deletePaymentAction(payment.id).catch(() => null)
      if (!result) {
        toast.error(NOT_SAVED_MESSAGE)
        return
      }
      setOpen(false)
      if (result.ok) toast.success('Payment deleted')
      else toast.error(saveErrorMessage(result.error))
    })
  }

  const targetAmount = target ? formatRupees(target.amountPaise) : ''

  return (
    <>
      {payments.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-4 text-center text-muted-foreground">No payments yet</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {payments.map((payment) => {
            const amount = formatRupees(payment.amountPaise)
            return (
              <li key={payment.id} className="flex items-center gap-2 py-1.5 pr-1 pl-4">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold tabular-nums">{amount}</p>
                  <p className="line-clamp-1 text-sm break-all text-muted-foreground">
                    {[PAYMENT_METHOD_LABEL[payment.method], formatDay(payment.paidOn), payment.note].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${amount} payment`}
                  className="text-muted-foreground"
                  onClick={() => {
                    setTarget(payment)
                    setOpen(true)
                  }}
                >
                  <Trash2Icon aria-hidden className="size-5" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${targetAmount} payment?`}
        message={
          target
            ? `Paid by ${PAYMENT_METHOD_LABEL[target.method]} on ${formatDay(target.paidOn)}${target.note ? ` (${target.note})` : ''}. It will no longer count as paid on this order.`
            : ''
        }
        confirmLabel="Delete payment"
        destructive
        pending={deleting}
        onConfirm={remove}
      />
    </>
  )
}
