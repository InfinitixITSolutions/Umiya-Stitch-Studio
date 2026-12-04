'use client'

import { ArchiveIcon, EllipsisVerticalIcon, PencilIcon } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { RestoreButton } from '@/components/restore-button'
import { TextFieldSheet } from '@/components/text-field-sheet'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { useOnHide } from '@/hooks/use-on-hide'
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { archiveGarmentAction, renameGarmentAction, restoreGarmentAction } from '../../actions'

type Props = { garmentId: string; name: string; archived: boolean }
type Sheet = 'menu' | 'rename' | 'archive' | null

/** The "More" button on a garment's page: rename it, or archive it. */
export function GarmentMenu({ garmentId, name, archived }: Props) {
  const [sheet, setSheet] = useState<Sheet>(null)
  const [opening, setOpening] = useState(0)
  const [archiving, startArchive] = useTransition()

  useOnHide(() => setSheet(null))
  const close = (open: boolean) => {
    if (!open) setSheet(null)
  }

  async function rename(value: string): Promise<string | null> {
    const result = await renameGarmentAction(garmentId, value)
    if (!result.ok) return result.fieldErrors?.name ?? result.error
    toast.success(`Renamed to ${value.trim()}`)
    return null
  }

  function archive() {
    startArchive(async () => {
      const result = await archiveGarmentAction(garmentId).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      setSheet(null)
      toast.success(`${name} archived`)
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
              <DrawerTitle className="text-lg font-semibold">{name}</DrawerTitle>
              <DrawerDescription className="sr-only">Actions for this garment</DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-2 px-4 pb-safe">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="justify-start"
                onClick={() => {
                  setOpening((count) => count + 1)
                  setSheet('rename')
                }}
              >
                <PencilIcon aria-hidden />
                Rename
              </Button>
              {!archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="justify-start text-destructive"
                  onClick={() => setSheet('archive')}
                >
                  <ArchiveIcon aria-hidden />
                  Archive garment
                </Button>
              )}
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      <TextFieldSheet
        key={opening}
        open={sheet === 'rename'}
        onOpenChange={close}
        title={`Rename ${name}`}
        description="Past orders keep the name they were booked with."
        label="Name"
        initialValue={name}
        submitLabel="Save"
        inputProps={{ autoCapitalize: 'words', maxLength: 40 }}
        onSave={rename}
      />

      <ConfirmSheet
        open={sheet === 'archive'}
        onOpenChange={close}
        title={`Archive ${name}?`}
        message="It will no longer show when measuring or booking. Saved measurements and past orders keep it, and you can restore it from Settings."
        confirmLabel="Archive garment"
        destructive
        pending={archiving}
        onConfirm={archive}
      />
    </>
  )
}

/** Shown at the top of an archived garment's page. */
export function ArchivedNotice({ garmentId, name }: { garmentId: string; name: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed py-2 pr-2 pl-4">
      <p className="min-w-0 flex-1 text-muted-foreground">Archived. Not shown when measuring or booking.</p>
      <RestoreButton name={name} onRestore={() => restoreGarmentAction(garmentId)} />
    </div>
  )
}
