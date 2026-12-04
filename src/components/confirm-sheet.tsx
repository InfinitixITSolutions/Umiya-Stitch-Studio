'use client'

import type { ReactNode } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { useCloseOnHide } from '@/hooks/use-close-on-hide'

type Props = {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel: string
  /** Red confirm button, for deleting or cancelling. */
  destructive?: boolean
  /** While the action runs the sheet stays open and the buttons are disabled. */
  pending?: boolean
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
}

/** A bottom sheet that asks "are you sure?" before an action that is hard to undo. */
export function ConfirmSheet({
  open,
  title,
  message,
  confirmLabel,
  destructive = false,
  pending = false,
  onConfirm,
  onOpenChange,
}: Props) {
  useCloseOnHide(() => {
    if (open) onOpenChange(false)
  })

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <DrawerContent>
        <div className="mx-auto w-full max-w-md">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
            <DrawerDescription className="text-base">{message}</DrawerDescription>
          </DrawerHeader>
          <DrawerFooter className="pb-safe">
            <SubmitButton
              type="button"
              size="lg"
              pending={pending}
              onPress={onConfirm}
              className={destructive ? 'bg-destructive text-white hover:bg-destructive/90' : undefined}
            >
              {confirmLabel}
            </SubmitButton>
            <DrawerClose asChild>
              <Button type="button" variant="outline" size="lg" disabled={pending}>
                Cancel
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
