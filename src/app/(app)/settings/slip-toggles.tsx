'use client'

import { useId, useOptimistic, useRef, useTransition } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { setToggleAction } from './actions'

/** Whether each order shows a Print and a Share button for its slip. Both start off. */
export function SlipToggles({ printEnabled, shareEnabled }: { printEnabled: boolean; shareEnabled: boolean }) {
  return (
    <div className="divide-y rounded-xl border bg-card">
      <Toggle setting="print_enabled" on={printEnabled} label="Print slip" hint="A Print button on each order, for an A5 paper slip." />
      <Toggle
        setting="share_enabled"
        on={shareEnabled}
        label="Share slip"
        hint="A Share button on each order, to send the slip as a picture, e.g. on WhatsApp."
      />
    </div>
  )
}

type ToggleProps = { setting: 'print_enabled' | 'share_enabled'; on: boolean; label: string; hint: string }

function Toggle({ setting, on, label, hint }: ToggleProps) {
  const id = useId()
  const [checked, setChecked] = useOptimistic(on)
  const [, startTransition] = useTransition()
  // Saves run in the order of the taps, so the last tap is what stays saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  function change(next: boolean) {
    startTransition(async () => {
      setChecked(next)
      const run = queue.current.then(() => setToggleAction(setting, next).catch(() => null))
      queue.current = run
      const result = await run
      if (!result?.ok) toast.error(result?.error ?? NOT_SAVED_MESSAGE)
    })
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <Label htmlFor={id} className="text-base">
          {label}
        </Label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch id={id} size="lg" checked={checked} onCheckedChange={change} aria-describedby={`${id}-hint`} />
    </div>
  )
}
