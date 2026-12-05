'use client'

import { ImageIcon } from 'lucide-react'
import { useRef, useTransition, type ChangeEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { logoFromFile, LOGO_FILE_MESSAGE } from '@/lib/logo-image'
import { saveLogoAction } from './actions'

/** The shop's logo: upload, change or remove it. It shows at the top of the slip. */
export function ShopLogo({ logo }: { logo: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [saving, startSave] = useTransition()

  function save(next: string | null, done: string) {
    startSave(async () => {
      const result = await saveLogoAction(next).catch(() => null)
      if (!result || !result.ok) {
        toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      toast.success(done)
    })
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Cleared so that choosing the same file again still counts.
    event.target.value = ''
    if (!file) return
    try {
      save(await logoFromFile(file), 'Logo saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : LOGO_FILE_MESSAGE)
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card py-3 pr-2 pl-4">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a small saved picture (data URL), nothing to optimise
          <img src={logo} alt="Shop logo" className="max-h-full max-w-full object-contain" />
        ) : (
          <ImageIcon aria-hidden className="size-6 text-muted-foreground" />
        )}
      </div>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-lg font-semibold">Logo</p>
        <p className="text-sm text-muted-foreground">{logo ? 'Shown at the top of the slip.' : 'No logo yet. A PNG or JPG works.'}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        <input ref={inputRef} type="file" accept="image/*" aria-label="Choose logo picture" className="sr-only" tabIndex={-1} onChange={choose} />
        <Button type="button" variant="outline" disabled={saving} onClick={() => inputRef.current?.click()}>
          {logo ? 'Change' : 'Upload'}
        </Button>
        {logo && (
          <Button type="button" variant="ghost" disabled={saving} onClick={() => save(null, 'Logo removed')}>
            Remove
          </Button>
        )}
      </div>
    </div>
  )
}
