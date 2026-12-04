'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { SubmitButton } from '@/components/submit-button'
import { NOT_SAVED_MESSAGE, type ActionResult } from '@/lib/action-result'

/** "Restore" on a row of archived things: puts it back in use, and says so. */
export function RestoreButton({ name, onRestore }: { name: string; onRestore: () => Promise<ActionResult<null>> }) {
  const [pending, startTransition] = useTransition()

  return (
    <SubmitButton
      type="button"
      variant="outline"
      pending={pending}
      aria-label={`Restore ${name}`}
      onPress={() =>
        startTransition(async () => {
          const result = await onRestore().catch(() => null)
          if (result?.ok) toast.success(`${name} restored`)
          else toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        })
      }
    >
      Restore
    </SubmitButton>
  )
}
