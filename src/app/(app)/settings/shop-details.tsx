'use client'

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
import { Textarea } from '@/components/ui/textarea'
import { useOnHide } from '@/hooks/use-on-hide'
import { fieldErrorsOf, NOT_SAVED_MESSAGE } from '@/lib/action-result'
import { shopSchema, type ShopInput } from '@/lib/settings-schema'
import { saveShopAction } from './actions'

/** The shop's name, address and phone (the slip's heading), with Edit. */
export function ShopDetails(shop: ShopInput) {
  const [open, setOpen] = useState(false)
  // Each opening is a fresh form with what is saved now.
  const [opening, setOpening] = useState(0)
  useOnHide(() => setOpen(false))

  return (
    <div className="flex items-start gap-3 rounded-xl border bg-card py-3 pr-2 pl-4">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-lg font-semibold wrap-anywhere">{shop.name}</p>
        <p className={shop.address ? 'wrap-anywhere whitespace-pre-line' : 'text-muted-foreground'}>{shop.address || 'No address'}</p>
        <p className={shop.phone ? 'tabular-nums' : 'text-muted-foreground'}>{shop.phone || 'No phone'}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        aria-label="Edit shop details"
        onClick={() => {
          setOpening((count) => count + 1)
          setOpen(true)
        }}
      >
        Edit
      </Button>
      <ShopSheet key={opening} open={open} onOpenChange={setOpen} shop={shop} />
    </div>
  )
}

function ShopSheet({ open, onOpenChange, shop }: { open: boolean; onOpenChange: (open: boolean) => void; shop: ShopInput }) {
  const formId = useId()
  const ids = { name: `${formId}-name`, address: `${formId}-address`, phone: `${formId}-phone` }
  const [values, setValues] = useState(shop)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, startSave] = useTransition()

  function change(field: keyof ShopInput, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => {
      if (!(field in current)) return current
      const rest = { ...current }
      delete rest[field]
      return rest
    })
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const parsed = shopSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrorsOf(parsed.error.issues))
      return
    }
    const input = parsed.data
    startSave(async () => {
      const result = await saveShopAction(input).catch(() => null)
      if (!result || !result.ok) {
        if (result?.fieldErrors) setErrors(result.fieldErrors)
        else toast.error(result?.error ?? NOT_SAVED_MESSAGE)
        return
      }
      onOpenChange(false)
      toast.success('Shop details saved')
    })
  }

  const errorOf = (field: keyof ShopInput) =>
    errors[field] && (
      <p id={`${ids[field]}-error`} className="text-sm font-medium text-destructive">
        {errors[field]}
      </p>
    )
  const invalid = (field: keyof ShopInput) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${ids[field]}-error` } : {}

  return (
    <Drawer open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DrawerContent>
        <form onSubmit={save} noValidate className="mx-auto w-full max-w-md overflow-y-auto">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">Shop details</DrawerTitle>
            <DrawerDescription className="text-base">Shown at the top of the slip.</DrawerDescription>
          </DrawerHeader>
          <div className="grid gap-4 px-4">
            <div className="grid gap-1.5">
              <Label htmlFor={ids.name} className="text-base">
                Shop name
              </Label>
              <Input
                id={ids.name}
                autoComplete="off"
                autoCapitalize="words"
                maxLength={80}
                value={values.name}
                onChange={(event) => change('name', event.target.value)}
                {...invalid('name')}
                className="text-lg"
              />
              {errorOf('name')}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={ids.address} className="text-base">
                Address
              </Label>
              <Textarea
                id={ids.address}
                rows={2}
                maxLength={200}
                value={values.address}
                onChange={(event) => change('address', event.target.value)}
                {...invalid('address')}
                className="min-h-20 text-lg"
              />
              {errorOf('address')}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={ids.phone} className="text-base">
                Phone
              </Label>
              <Input
                id={ids.phone}
                type="tel"
                autoComplete="off"
                enterKeyHint="done"
                maxLength={40}
                value={values.phone}
                onChange={(event) => change('phone', event.target.value)}
                {...invalid('phone')}
                className="text-lg tabular-nums"
              />
              {errorOf('phone')}
            </div>
          </div>
          <DrawerFooter className="pb-safe">
            <SubmitButton size="lg" pending={saving} pendingText="Saving…">
              Save
            </SubmitButton>
            <DrawerClose asChild>
              <Button type="button" variant="outline" size="lg" disabled={saving}>
                Cancel
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}
