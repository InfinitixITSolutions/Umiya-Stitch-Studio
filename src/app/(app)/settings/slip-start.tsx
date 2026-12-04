'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { TextFieldSheet } from '@/components/text-field-sheet'
import { Button } from '@/components/ui/button'
import { useOnHide } from '@/hooks/use-on-hide'
import { SETTINGS_MESSAGES } from '@/lib/settings-schema'
import { setSlipStartAction } from './actions'

/** "Next slip: #1745", and Change, e.g. to carry on from the paper slip book. */
export function SlipStart({ nextSlipNo }: { nextSlipNo: number }) {
  const [open, setOpen] = useState(false)
  const [opening, setOpening] = useState(0)
  useOnHide(() => setOpen(false))

  async function save(value: string): Promise<string | null> {
    const text = value.trim()
    if (!/^\d{1,8}$/.test(text)) return SETTINGS_MESSAGES.slipStart
    const next = Number(text)
    const result = await setSlipStartAction(next)
    if (!result.ok) return result.fieldErrors?.next ?? result.error
    toast.success(`The next slip is #${next}`)
    return null
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card py-3 pr-2 pl-4">
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold tabular-nums">{`Next slip: #${nextSlipNo}`}</p>
        <p className="text-sm text-muted-foreground">The next order gets this number.</p>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setOpening((count) => count + 1)
          setOpen(true)
        }}
      >
        Change
      </Button>
      <TextFieldSheet
        key={opening}
        open={open}
        onOpenChange={setOpen}
        title="Next slip number"
        description="To carry on from the paper slip book. It can only go up."
        label="Next slip number"
        initialValue={String(nextSlipNo)}
        submitLabel="Save"
        inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 8 }}
        onSave={save}
      />
    </div>
  )
}
