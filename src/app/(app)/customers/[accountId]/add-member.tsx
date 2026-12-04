'use client'

import { PlusIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'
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
import { addPersonAction } from '../actions'

/** "+ Add member" in the family row: a sheet that asks for the name, then shows the new member. */
export function AddMember({ accountId }: { accountId: string }) {
  const router = useRouter()
  const nameId = useId()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useOnHide(() => setOpen(false))

  function save(event: FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await addPersonAction(accountId, name).catch(() => null)
      if (!result || !result.ok) {
        setError(result ? (result.fieldErrors?.name ?? result.error) : NOT_SAVED_MESSAGE)
        return
      }
      setOpen(false)
      setName('')
      setError(null)
      toast.success(`${name.trim()} added`)
      router.replace(`/customers/${accountId}?person=${result.data.personId}`)
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-primary/50 px-4 font-medium whitespace-nowrap text-primary active:bg-primary/10"
      >
        <PlusIcon aria-hidden className="size-4" />
        Add member
      </button>

      <Drawer open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DrawerContent>
          <form onSubmit={save} noValidate className="mx-auto w-full max-w-md">
            <DrawerHeader>
              <DrawerTitle className="text-lg font-semibold">Add family member</DrawerTitle>
              <DrawerDescription className="text-base">Same mobile number, own measurements.</DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-1.5 px-4">
              <Label htmlFor={nameId} className="text-base">
                Name
              </Label>
              <Input
                id={nameId}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="done"
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setError(null)
                }}
                aria-invalid={error ? true : undefined}
                className="text-lg"
              />
              {error && <p className="text-sm font-medium text-destructive">{error}</p>}
            </div>
            <DrawerFooter className="pb-safe">
              <SubmitButton size="lg" pending={pending} pendingText="Saving…">
                Save member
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
    </>
  )
}
