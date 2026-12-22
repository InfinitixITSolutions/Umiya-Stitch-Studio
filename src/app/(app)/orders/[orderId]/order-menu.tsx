'use client'

import { BanIcon, EllipsisVerticalIcon, Trash2Icon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { useOnHide } from '@/hooks/use-on-hide'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatRupees } from '@/lib/money'
import { saveErrorMessage } from '@/lib/order-schema'
import { deleteOrderAction, setStatusAction } from '../actions'

type Props = {
  orderId: string
  slipNo: number
  paidPaise: number
  /** Only an open order (booked or ready) can be cancelled. Any order can be deleted. */
  canCancel: boolean
}

/** The "More" button on an order: Cancel order (open orders) and Delete order, each behind an "are you sure?" sheet. */
export function OrderMenu({ orderId, slipNo, paidPaise, canCancel }: Props) {
  const router = useRouter()
  const [sheet, setSheet] = useState<'menu' | 'cancel' | 'delete' | null>(null)
  const [cancelling, startCancel] = useTransition()
  const [deleting, startDelete] = useTransition()

  useOnHide(() => setSheet(null))
  const close = (open: boolean) => {
    if (!open) setSheet(null)
  }

  function cancelOrder() {
    startCancel(async () => {
      const result = await setStatusAction(orderId, 'cancelled').catch(() => null)
      if (!result) {
        toast.error(NOT_SAVED_MESSAGE)
        return
      }
      setSheet(null)
      if (result.ok) toast.success(`Slip #${slipNo} cancelled`)
      else toast.error(saveErrorMessage(result.error))
    })
  }

  function deleteOrder() {
    startDelete(async () => {
      const result = await deleteOrderAction(orderId).catch(() => null)
      if (!result) {
        toast.error(NOT_SAVED_MESSAGE)
        return
      }
      if (!result.ok) {
        setSheet(null)
        toast.error(saveErrorMessage(result.error))
        return
      }
      // The order page no longer exists: leave it for the list.
      toast.success(`Slip #${slipNo} deleted`)
      router.replace('/orders')
    })
  }

  const paid = paidPaise > 0 ? ` ${formatRupees(paidPaise)} was paid on this order.` : ''
  const payments = paidPaise > 0 ? ` and ${formatRupees(paidPaise)} of payments` : ''

  return (
    <>
      <Button type="button" variant="ghost" size="icon" aria-label="More" onClick={() => setSheet('menu')}>
        <EllipsisVerticalIcon aria-hidden className="size-6" />
      </Button>

      <Drawer open={sheet === 'menu'} onOpenChange={close}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md">
            <DrawerHeader>
              <DrawerTitle className="text-lg font-semibold">{`Slip #${slipNo}`}</DrawerTitle>
              <DrawerDescription className="sr-only">Actions for this order</DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-2 px-4 pb-safe">
              {canCancel && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="justify-start text-destructive"
                  onClick={() => setSheet('cancel')}
                >
                  <BanIcon aria-hidden />
                  Cancel order
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="justify-start text-destructive"
                onClick={() => setSheet('delete')}
              >
                <Trash2Icon aria-hidden />
                Delete order
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      <ConfirmSheet
        open={sheet === 'cancel'}
        onOpenChange={close}
        title={`Cancel slip #${slipNo}?`}
        message={`It stays in the customer's history, marked cancelled. This can't be undone.${paid}`}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        destructive
        pending={cancelling}
        onConfirm={cancelOrder}
      />

      <ConfirmSheet
        open={sheet === 'delete'}
        onOpenChange={close}
        title={`Delete slip #${slipNo}?`}
        message={`The order, its items${payments} are removed for good, and the slip number is not used again. The customer's saved measurements stay. This can't be undone.`}
        confirmLabel="Delete order"
        cancelLabel="Keep order"
        destructive
        pending={deleting}
        onConfirm={deleteOrder}
      />
    </>
  )
}
