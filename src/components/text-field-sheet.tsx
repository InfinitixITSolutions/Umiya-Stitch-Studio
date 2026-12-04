'use client'

import { useId, useState, useTransition, type ComponentProps, type FormEvent, type ReactNode } from 'react'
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
import { NOT_SAVED_MESSAGE } from '@/lib/action-result'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  label: string
  initialValue?: string
  submitLabel: string
  inputProps?: Omit<ComponentProps<typeof Input>, 'id' | 'value' | 'onChange' | 'aria-invalid'>
  /** Saves what was typed: a message to show under the field, or null once saved (the sheet then closes). */
  onSave: (value: string) => Promise<string | null>
}

/**
 * A bottom sheet with one text field and Save, e.g. a garment's name. Give it a new `key`
 * each time it opens, so it starts from `initialValue` again.
 */
export function TextFieldSheet({ open, onOpenChange, title, description, label, initialValue = '', submitLabel, inputProps, onSave }: Props) {
  const inputId = useId()
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function save(event: FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const message = await onSave(value).catch(() => NOT_SAVED_MESSAGE)
      if (message) setError(message)
      else onOpenChange(false)
    })
  }

  return (
    <Drawer open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DrawerContent>
        <form onSubmit={save} noValidate className="mx-auto w-full max-w-md overflow-y-auto">
          <DrawerHeader>
            <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
            <DrawerDescription className="text-base">{description}</DrawerDescription>
          </DrawerHeader>
          <div className="grid gap-1.5 px-4">
            <Label htmlFor={inputId} className="text-base">
              {label}
            </Label>
            <Input
              autoComplete="off"
              enterKeyHint="done"
              {...inputProps}
              id={inputId}
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setError(null)
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
              className="text-lg"
            />
            {error && (
              <p id={`${inputId}-error`} className="text-sm font-medium text-destructive">
                {error}
              </p>
            )}
          </div>
          <DrawerFooter className="pb-safe">
            <SubmitButton size="lg" pending={pending} pendingText="Saving…">
              {submitLabel}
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
