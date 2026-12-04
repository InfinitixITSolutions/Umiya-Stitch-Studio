'use client'

import { LogOutIcon } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { Button } from '@/components/ui/button'
import { useOnHide } from '@/hooks/use-on-hide'
import { signOut } from '@/app/login/actions'

/** Log out, after asking: logging in again needs the email and password. */
export function LogOut() {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  useOnHide(() => setOpen(false))

  return (
    <>
      <Button type="button" variant="outline" size="lg" className="text-destructive" onClick={() => setOpen(true)}>
        <LogOutIcon aria-hidden />
        Log out
      </Button>
      <ConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title="Log out?"
        message="Logging in again needs the shop's email and password."
        confirmLabel="Log out"
        destructive
        pending={pending}
        onConfirm={() =>
          startTransition(async () => {
            // On success the action goes to the login page.
            await signOut().catch(() => toast.error('Could not log out. Check internet and try again.'))
          })
        }
      />
    </>
  )
}
