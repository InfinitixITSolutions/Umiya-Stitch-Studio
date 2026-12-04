'use client'

import { BanIcon, EllipsisVerticalIcon } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { useOnHide } from '@/hooks/use-on-hide'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatRupees } from '@/lib/money'
import { saveErrorMessage } from '@/lib/order-schema'
import { setStatusAction } from '../actions'

type Props = { orderId: string; slipNo: number; paidPaise: number }

/** The "More" button on an open order: Cancel order, behind an "are you sure?" sheet. */
export function OrderMenu({ orderId, slipNo, paidPaise }: Props) {
  const [sheet, setSheet] = useState<'menu' | 'cancel' | null>(null)
  const [cancelling, startCancel] = useTransition()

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

  const paid = paidPaise > 0 ? ` ${formatRupees(paidPaise)} was paid on this order.` : ''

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
    </>
  )
}
