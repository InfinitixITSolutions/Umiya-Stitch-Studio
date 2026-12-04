'use client'

import { ArchiveIcon, EllipsisVerticalIcon, SmartphoneIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useOnHide } from '@/hooks/use-on-hide'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { formatMobile, normalizeMobile } from '@/lib/mobile'
import { archivePersonAction, movePersonAction } from '../actions'

type Person = { id: string; name: string }
type Sheet = 'menu' | 'move' | 'archive' | null

/** The "More" button in the customer header: move this person to another mobile, or archive them. */
export function PersonMenu({ accountId, person }: { accountId: string; person: Person }) {
  const router = useRouter()
  const [sheet, setSheet] = useState<Sheet>(null)
  const [archiving, startArchive] = useTransition()

  useOnHide(() => setSheet(null))
  const close = (open: boolean) => {
    if (!open) setSheet(null)
  }

  function archive() {
    startArchive(async () => {
      const result = await archivePersonAction(person.id).catch(() => null)
      if (!result || !result.ok) {
        toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      setSheet(null)
      toast.success(`${person.name} archived`)
      router.replace(`/customers/${accountId}`)
    })
  }

  return (
    <>
      <Button type="button" variant="ghost" size="icon" aria-label="More" onClick={() => setSheet('menu')}>
        <EllipsisVerticalIcon aria-hidden className="size-6" />
      </Button>

      <Drawer open={sheet === 'menu'} onOpenChange={close}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md">
            <DrawerHeader>
              <DrawerTitle className="text-lg font-semibold">{person.name}</DrawerTitle>
              <DrawerDescription className="sr-only">Actions for this family member</DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-2 px-4 pb-safe">
              <Button type="button" variant="outline" size="lg" className="justify-start" onClick={() => setSheet('move')}>
                <SmartphoneIcon aria-hidden />
                Move to another mobile
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="justify-start text-destructive"
                onClick={() => setSheet('archive')}
              >
                <ArchiveIcon aria-hidden />
                Archive
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      <MoveSheet open={sheet === 'move'} onOpenChange={close} person={person} />

      <ConfirmSheet
        open={sheet === 'archive'}
        onOpenChange={close}
        title={`Archive ${person.name}?`}
        message="They will no longer show in search or in the family list. Their orders and measurements are kept."
        confirmLabel="Archive"
        destructive
        pending={archiving}
        onConfirm={archive}
      />
    </>
  )
}

function MoveSheet({ open, onOpenChange, person }: { open: boolean; onOpenChange: (open: boolean) => void; person: Person }) {
  const router = useRouter()
  const mobileId = useId()
  const [mobile, setMobile] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function move(event: FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await movePersonAction(person.id, mobile).catch(() => null)
      if (!result || !result.ok) {
        setError(result ? (result.fieldErrors?.mobile ?? result.error) : NOT_SAVED_MESSAGE)
        return
      }
      const target = normalizeMobile(mobile)
      onOpenChange(false)
      setMobile('')
      setError(null)
      toast.success(target ? `${person.name} moved to ${formatMobile(target)}` : `${person.name} moved`)
      router.replace(`/customers/${result.data.accountId}?person=${person.id}`)
    })
  }

  return (
    <Drawer open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DrawerContent>
        <form onSubmit={move} noValidate className="mx-auto w-full max-w-md">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">Move {person.name}</DrawerTitle>
            <DrawerDescription className="text-base">
              For when they have their own phone now. Their measurements and orders go with them.
            </DrawerDescription>
          </DrawerHeader>
          <div className="grid gap-1.5 px-4">
            <Label htmlFor={mobileId} className="text-base">
              New mobile number
            </Label>
            <Input
              id={mobileId}
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              value={mobile}
              onChange={(event) => {
                setMobile(event.target.value)
                setError(null)
              }}
              aria-invalid={error ? true : undefined}
              className="text-lg tabular-nums"
            />
            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          </div>
          <DrawerFooter className="pb-safe">
            <SubmitButton size="lg" pending={pending} pendingText="Moving…">
              Move
            </SubmitButton>
            <DrawerClose asChild>
              <Button type="button" variant="outline" size="lg" disabled={pending}>
                Cancel
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}
