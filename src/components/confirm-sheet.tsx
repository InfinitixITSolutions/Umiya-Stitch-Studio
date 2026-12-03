'use client'

import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  message?: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void
}

/** Bottom-sheet confirmation; replaces window.confirm on phones. */
export function ConfirmSheet({ open, onOpenChange, title, message, confirmLabel, destructive, onConfirm }: Props) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle className="text-lg">{title}</DrawerTitle>
          {message && <DrawerDescription className="text-base">{message}</DrawerDescription>}
        </DrawerHeader>
        <DrawerFooter className="pb-safe">
          <Button
            className="h-12 text-base"
            variant={destructive ? 'destructive' : 'default'}
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            {confirmLabel}
          </Button>
          <Button className="h-12 text-base" variant="outline" onClick={() => onOpenChange(false)}>
            Keep it
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
